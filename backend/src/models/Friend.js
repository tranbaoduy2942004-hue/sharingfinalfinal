import mongoose from "mongoose";

const friendSchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    friend_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  },
  { timestamps: true }
);

friendSchema.index({ user_id: 1, friend_id: 1 }, { unique: true });

const Friend = mongoose.model("Friend", friendSchema);
export default Friend;
