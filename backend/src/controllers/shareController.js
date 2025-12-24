import mongoose from "mongoose";
import SharePost from "../models/SharePost.js";
import Photo from "../models/Photo.js";

const isValidObjectId = (v) => mongoose.Types.ObjectId.isValid(v);

const COMMENT_FIELDS = "_id first_name last_name login_name";

//shape share post object
function shapeSharePost(doc, currentUserId = null) {
  const p = doc?.toObject ? doc.toObject() : doc;
  if (!p) return null;

  const photo = p.photo_id; 
  const likesArr = Array.isArray(photo?.likes) ? photo.likes : [];
  const likedByMe =
    !!currentUserId && likesArr.some((id) => id?.toString?.() === currentUserId.toString());

  return {
    _id: p._id,
    type: "share",
    caption: p.caption || "",
    date_time: p.date_time,
    owner_id: p.owner_id,

    photo: photo
      ? {
          ...photo,
          likes_count: likesArr.length,
          liked_by_me: likedByMe,
        }
      : null,
  };
}

// POST /shares (share a photo to my profile)
export async function sharePhoto(req, res) {
  try {
    const userId = req.user?._id;
    if (!userId) return res.sendStatus(401);

    const { photo_id, caption } = req.body || {};
    if (!isValidObjectId(photo_id)) {
      return res.status(400).json({ error: "Invalid photo_id" });
    }

    const exists = await Photo.findById(photo_id);
    if (!exists) return res.status(404).json({ error: "Photo not found" });

    const share = await SharePost.create({
      owner_id: userId,
      photo_id,
      caption: typeof caption === "string" ? caption.trim() : "",
      date_time: new Date(),
    });

    const populated = await SharePost.findById(share._id)
      .populate({
        path: "photo_id",
        populate: { path: "comments.user_id", select: COMMENT_FIELDS },
      })
      .lean();

    return res.status(201).json(shapeSharePost(populated, userId));
  } catch (err) {
    
    if (err?.code === 11000) {
      return res.status(409).json({ error: "You already shared this photo" });
    }
    console.error("sharePhoto error:", err);
    return res.status(500).send("Server error");
  }
}

// DELETE /shares/:id (remove share from my profile)
export async function unshare(req, res) {
  try {
    const userId = req.user?._id;
    if (!userId) return res.sendStatus(401);

    const shareId = req.params.id;
    if (!isValidObjectId(shareId)) {
      return res.status(400).json({ error: "Invalid share id" });
    }

    const share = await SharePost.findById(shareId);
    if (!share) return res.status(404).json({ error: "Share not found" });

    if (share.owner_id.toString() !== userId.toString() && req.user?.role !== "admin") {
      return res.status(403).json({ error: "Not allowed" });
    }

    await SharePost.deleteOne({ _id: shareId });
    return res.status(200).json({ success: true });
  } catch (err) {
    console.error("unshare error:", err);
    return res.status(500).send("Server error");
  }
}

// GET /profilePosts/:userId  (photos + shares in one feed)
export async function getProfilePosts(req, res) {
  try {
    const viewerId = req.user?._id || null;
    const profileUserId = req.params.userId;

    if (!isValidObjectId(profileUserId)) {
      return res.status(400).json({ error: "Invalid user id" });
    }

    // 1) Own photos
    const photos = await Photo.find({ user_id: profileUserId })
      .sort({ date_time: -1 })
      .populate("comments.user_id", COMMENT_FIELDS)
      .lean();

    const shapedPhotos = photos.map((ph) => {
      const likesArr = Array.isArray(ph.likes) ? ph.likes : [];
      const likedByMe =
        !!viewerId && likesArr.some((id) => id?.toString?.() === viewerId.toString());
      return {
        ...ph,
        type: "photo",
        likes_count: likesArr.length,
        liked_by_me: likedByMe,
      };
    });

    // 2) Shares by that user
    const shares = await SharePost.find({ owner_id: profileUserId })
      .sort({ date_time: -1 })
      .populate({
        path: "photo_id",
        populate: { path: "comments.user_id", select: COMMENT_FIELDS },
      })
      .lean();

    const shapedShares = shares.map((s) => shapeSharePost(s, viewerId));

    // 3) Merge & sort by date_time desc
    const merged = [...shapedPhotos, ...shapedShares].sort(
      (a, b) => new Date(b.date_time).getTime() - new Date(a.date_time).getTime()
    );

    return res.status(200).json(merged);
  } catch (err) {
    console.error("getProfilePosts error:", err);
    return res.status(500).send("Server error");
  }
}

// GET /shareCount/:userId
export async function getShareCount(req, res) {
  try {
    const { userId } = req.params;

    if (!isValidObjectId(userId)) {
      return res.status(400).json({ error: "Invalid user id" });
    }

    const count = await SharePost.countDocuments({ owner_id: userId });
    return res.status(200).json({ shareCount: count });
  } catch (err) {
    console.error("getShareCount error:", err);
    return res.status(500).json({ error: "Server error" });
  }
}




