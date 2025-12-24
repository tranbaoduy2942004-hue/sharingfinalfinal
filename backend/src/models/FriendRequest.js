import mongoose from "mongoose";

const friendRequestSchema = new mongoose.Schema(
  {
    from_user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    to_user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    status: { type: String, enum: ["pending", "accepted", "declined"], default: "pending", index: true },
  },
  { timestamps: true }
);

friendRequestSchema.index(
  { from_user_id: 1, to_user_id: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } }
);

const FriendRequest = mongoose.model("FriendRequest", friendRequestSchema);
export default FriendRequest;
