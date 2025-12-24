
import mongoose from "mongoose";

const sharePostSchema = new mongoose.Schema({
  owner_id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }, 
  photo_id: { type: mongoose.Schema.Types.ObjectId, ref: "Photo", required: true }, 
  caption: { type: String, default: "" }, 
  date_time: { type: Date, default: Date.now },
}, { timestamps: true });

sharePostSchema.index({ owner_id: 1, photo_id: 1 });

export default mongoose.model("SharePost", sharePostSchema);
