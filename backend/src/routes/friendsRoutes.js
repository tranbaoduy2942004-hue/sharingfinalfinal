import express from "express";
import { verifyToken } from "../middleware/verifyToken.js";
import {
  getFriendStatus,
  sendFriendRequest,
  cancelFriendRequest,
  acceptFriendRequest,
  declineFriendRequest,
} from "../controllers/friendsController.js";

const router = express.Router();

router.use(verifyToken);

router.get("/friends/status", getFriendStatus);
router.post("/friends/requests", sendFriendRequest);
router.delete("/friends/requests/:requestId", cancelFriendRequest);
router.post("/friends/requests/:requestId/accept", acceptFriendRequest);
router.post("/friends/requests/:requestId/decline", declineFriendRequest);

export default router;
