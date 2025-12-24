import express from "express";
import { verifyToken } from "../middleware/verifyToken.js";
import {
  sharePhoto,
  unshare,
  getProfilePosts,
  getShareCount,
} from "../controllers/shareController.js";

const router = express.Router();
router.use(verifyToken);

// share photo về profile của mình
router.post("/shares", sharePhoto);

router.delete("/shares/:id", unshare);

// lấy feed profile (photos + shares)
router.get("/profilePosts/:userId", getProfilePosts);

// số lần share của 1 user
router.get("/shareCount/:userId", getShareCount);
export default router;
