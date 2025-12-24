import mongoose from "mongoose";
import FriendRequest from "../models/FriendRequest.js";
import Friend from "../models/Friend.js";

const isValidObjectId = (v) => mongoose.Types.ObjectId.isValid(v);

/**
 * GET /friends/status?userIds=ID1,ID2,ID3
 * Trả về mapping:
 * {
 *   "<id>": { status: "none" | "friends" | "outgoing_pending" | "incoming_pending", requestId?: "..." }
 * }
 */
export async function getFriendStatus(req, res) {
  try {
    const meId = req.user?._id;
    if (!meId) return res.sendStatus(401);

    const raw = (req.query.userIds || "").toString().trim();
    if (!raw) return res.status(200).json({});

    const ids = raw
      .split(",")
      .map((s) => s.trim())
      .filter((id) => isValidObjectId(id) && String(id) !== String(meId));

    if (ids.length === 0) return res.status(200).json({});

    // 1) Friends
    const friends = await Friend.find({
      user_id: meId,
      friend_id: { $in: ids },
    }).lean();

    const friendSet = new Set(friends.map((f) => String(f.friend_id)));

    // 2) Pending outgoing
    const outgoing = await FriendRequest.find({
      from_user_id: meId,
      to_user_id: { $in: ids },
      status: "pending",
    }).lean();

    // 3) Pending incoming
    const incoming = await FriendRequest.find({
      from_user_id: { $in: ids },
      to_user_id: meId,
      status: "pending",
    }).lean();

    const outMap = new Map(outgoing.map((r) => [String(r.to_user_id), r]));
    const inMap = new Map(incoming.map((r) => [String(r.from_user_id), r]));

    const result = {};
    for (const id of ids) {
      const key = String(id);

      if (friendSet.has(key)) {
        result[key] = { status: "friends" };
        continue;
      }

      if (outMap.has(key)) {
        result[key] = { status: "outgoing_pending", requestId: String(outMap.get(key)._id) };
        continue;
      }

      if (inMap.has(key)) {
        result[key] = { status: "incoming_pending", requestId: String(inMap.get(key)._id) };
        continue;
      }

      result[key] = { status: "none" };
    }

    return res.status(200).json(result);
  } catch (err) {
    console.error("getFriendStatus error:", err);
    return res.status(500).send("Server error");
  }
}

/**
 * POST /friends/requests
 * body: { toUserId }
 * tạo lời mời pending
 */
export async function sendFriendRequest(req, res) {
  try {
    const meId = req.user?._id;
    if (!meId) return res.sendStatus(401);

    const { toUserId } = req.body || {};
    if (!isValidObjectId(toUserId)) {
      return res.status(400).json({ error: "Invalid toUserId" });
    }
    if (String(toUserId) === String(meId)) {
      return res.status(400).json({ error: "Cannot friend yourself" });
    }

    // Nếu đã là bạn bè thì thôi
    const alreadyFriend = await Friend.findOne({ user_id: meId, friend_id: toUserId }).lean();
    if (alreadyFriend) {
      return res.status(200).json({ status: "friends" });
    }

    // Nếu người kia đã gửi pending cho mình -> accept luôn cho nhanh
    const incoming = await FriendRequest.findOne({
      from_user_id: toUserId,
      to_user_id: meId,
      status: "pending",
    });

    if (incoming) {
      incoming.status = "accepted";
      await incoming.save();

      await Friend.updateOne(
        { user_id: meId, friend_id: toUserId },
        { $set: { user_id: meId, friend_id: toUserId } },
        { upsert: true }
      );
      await Friend.updateOne(
        { user_id: toUserId, friend_id: meId },
        { $set: { user_id: toUserId, friend_id: meId } },
        { upsert: true }
      );

      return res.status(200).json({ status: "friends" });
    }

    // Tạo outgoing pending (unique index sẽ chặn trùng)
    const reqDoc = await FriendRequest.create({
      from_user_id: meId,
      to_user_id: toUserId,
      status: "pending",
    });

    return res.status(201).json({
      status: "outgoing_pending",
      requestId: String(reqDoc._id),
    });
  } catch (err) {
    if (err?.code === 11000) {
      // đã có pending request
      return res.status(200).json({ status: "outgoing_pending" });
    }
    console.error("sendFriendRequest error:", err);
    return res.status(500).send("Server error");
  }
}

/**
 * DELETE /friends/requests/:requestId
 * Hủy lời mời (chỉ người gửi được hủy, chỉ pending)
 */
export async function cancelFriendRequest(req, res) {
  try {
    const meId = req.user?._id;
    if (!meId) return res.sendStatus(401);

    const { requestId } = req.params;
    if (!isValidObjectId(requestId)) {
      return res.status(400).json({ error: "Invalid request id" });
    }

    const reqDoc = await FriendRequest.findById(requestId);
    if (!reqDoc) return res.status(404).json({ error: "Request not found" });

    if (String(reqDoc.from_user_id) !== String(meId)) {
      return res.status(403).json({ error: "Not allowed" });
    }
    if (reqDoc.status !== "pending") {
      return res.status(400).json({ error: "Request is not pending" });
    }

    await FriendRequest.deleteOne({ _id: requestId });
    return res.status(200).json({ success: true });
  } catch (err) {
    console.error("cancelFriendRequest error:", err);
    return res.status(500).send("Server error");
  }
}

/**
 * POST /friends/requests/:requestId/accept
 */
export async function acceptFriendRequest(req, res) {
  try {
    const meId = req.user?._id;
    if (!meId) return res.sendStatus(401);

    const { requestId } = req.params;
    if (!isValidObjectId(requestId)) return res.status(400).json({ error: "Invalid request id" });

    const reqDoc = await FriendRequest.findById(requestId);
    if (!reqDoc) return res.status(404).json({ error: "Request not found" });

    // Chỉ người nhận được accept
    if (String(reqDoc.to_user_id) !== String(meId)) {
      return res.status(403).json({ error: "Not allowed" });
    }
    if (reqDoc.status !== "pending") {
      return res.status(400).json({ error: "Request is not pending" });
    }

    reqDoc.status = "accepted";
    await reqDoc.save();

    const otherId = reqDoc.from_user_id;

    await Friend.updateOne(
      { user_id: meId, friend_id: otherId },
      { $set: { user_id: meId, friend_id: otherId } },
      { upsert: true }
    );
    await Friend.updateOne(
      { user_id: otherId, friend_id: meId },
      { $set: { user_id: otherId, friend_id: meId } },
      { upsert: true }
    );

    return res.status(200).json({ status: "friends" });
  } catch (err) {
    console.error("acceptFriendRequest error:", err);
    return res.status(500).send("Server error");
  }
}

/**
 * POST /friends/requests/:requestId/decline
 */
export async function declineFriendRequest(req, res) {
  try {
    const meId = req.user?._id;
    if (!meId) return res.sendStatus(401);

    const { requestId } = req.params;
    if (!isValidObjectId(requestId)) return res.status(400).json({ error: "Invalid request id" });

    const reqDoc = await FriendRequest.findById(requestId);
    if (!reqDoc) return res.status(404).json({ error: "Request not found" });

    if (String(reqDoc.to_user_id) !== String(meId)) {
      return res.status(403).json({ error: "Not allowed" });
    }
    if (reqDoc.status !== "pending") {
      return res.status(400).json({ error: "Request is not pending" });
    }

    reqDoc.status = "declined";
    await reqDoc.save();

    return res.status(200).json({ status: "none" });
  } catch (err) {
    console.error("declineFriendRequest error:", err);
    return res.status(500).send("Server error");
  }
}
