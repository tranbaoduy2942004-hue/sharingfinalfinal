import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import Photo from '../models/Photo.js';

const imagesDir = path.join(process.cwd(), 'images');
const COMMENT_FIELDS = '_id first_name last_name login_name';

const isValidObjectId = (value) => mongoose.Types.ObjectId.isValid(value);

const isOwnerOrAdmin = (resourceUserId, user) =>
    !!user && (user.role === 'admin' || resourceUserId?.toString() === user._id);

//shape photo object
function shapePhoto(doc, currentUserId = null) {
    if (!doc) return null;
    const p = doc.toObject ? doc.toObject() : doc;

    const likesArr = Array.isArray(p.likes) ? p.likes : [];
    const likedByMe =
        !!currentUserId &&
        likesArr.some((id) => id?.toString?.() === currentUserId.toString());

    return {
        ...p,
        comments: (p.comments || []).map((c) => {
            const cLikes = Array.isArray(c.likes) ? c.likes : [];
            const cLikedByMe =
                !!currentUserId &&
                cLikes.some((id) => id?.toString?.() === currentUserId.toString());

            return {
                _id: c._id,
                comment: c.comment,
                date_time: c.date_time,
                user: c.user || c.user_id,
                likes: cLikes,
                likes_count: cLikes.length,
                liked_by_me: cLikedByMe,
            };
        }),
        likes_count: likesArr.length,
        liked_by_me: likedByMe,
    };
}


//fetch photo with populated comments
async function fetchPhotoWithComments(photoId) {
    return Photo.findById(photoId)
        .populate('comments.user_id', COMMENT_FIELDS)
        .lean();
}

// GET /photosOfUser/:id
export async function getPhotosOfUser(req, res) {
    try {
        const photos = await Photo.find({ user_id: req.params.id })
            .sort({ date_time: -1 })
            .populate("comments.user_id", COMMENT_FIELDS)
            .lean();

        const userId = req.user?._id || null;
        const shaped = photos.map((p) => shapePhoto(p, userId));

        return res.status(200).json(shaped);
    } catch (err) {
        console.error("photosOfUser error:", err);
        return res.status(500).send("Server error");
    }
}



// POST /commentsOfPhoto/:photo_id
export async function addComment(req, res) {
    try {
        const { comment } = req.body || {};
        if (!comment || typeof comment !== 'string' || comment.trim() === '') {
            return res.status(400).send('Empty comment');
        }

        const photo = await Photo.findById(req.params.photo_id);
        if (!photo) return res.status(400).send('Photo not found');

        const userId = req.user?._id;
        if (!userId) return res.sendStatus(401);

        photo.comments.push({
            comment: comment.trim(),
            date_time: new Date(),
            user_id: userId,
        });

        await photo.save();

        const updated = await fetchPhotoWithComments(req.params.photo_id);
        return res.status(200).json(shapePhoto(updated, req.user?._id || null));
    } catch (err) {
        console.error('addComment error:', err);
        return res.status(500).send('Server error');
    }
}

// Post /photos/new
export async function uploadNewPhoto(req, res) {
    try {
        if (!req.file) {
            return res.status(400).send('No file uploaded');
        }
        const userId = req.user?._id;
        if (!userId) return res.sendStatus(401);

        const photo = await Photo.create({
            file_name: req.file.filename,
            date_time: new Date(),
            user_id: userId,
            comments: [],
        });

        return res.status(201).json(photo);
    } catch (err) {
        console.error('uploadNewPhoto error:', err);
        return res.status(500).send('Server error');
    }
}

// DELETE /photos/:id
export async function deletePhoto(req, res) {
    try {
        const photoId = req.params.id;
        if (!isValidObjectId(photoId)) {
            return res.status(400).json({ error: 'Invalid photo id' });
        }

        const photo = await Photo.findById(photoId);
        if (!photo) return res.status(404).json({ error: 'Photo not found' });

        if (!isOwnerOrAdmin(photo.user_id, req.user)) {
            return res.status(403).json({ error: 'Not allowed to delete this photo' });
        }

        await Photo.deleteOne({ _id: photoId });

        if (photo.file_name) {
            const filePath = path.join(imagesDir, photo.file_name);
            fs.promises.unlink(filePath).catch(() => { });
        }

        return res.status(200).json({ success: true });
    } catch (err) {
        console.error('deletePhoto error:', err);
        return res.status(500).send('Server error');
    }
}

// PUT /commentsOfPhoto/:photo_id/:comment_id
export async function updateComment(req, res) {
    try {
        const { photo_id: photoId, comment_id: commentId } = req.params;
        if (!isValidObjectId(photoId) || !isValidObjectId(commentId)) {
            return res.status(400).json({ error: 'Invalid id' });
        }

        const { comment } = req.body || {};
        if (!comment || typeof comment !== 'string' || comment.trim() === '') {
            return res.status(400).json({ error: 'Empty comment' });
        }

        const photo = await Photo.findById(photoId);
        if (!photo) return res.status(404).json({ error: 'Photo not found' });

        const cmt = photo.comments.id(commentId);
        if (!cmt) return res.status(404).json({ error: 'Comment not found' });

        if (!isOwnerOrAdmin(cmt.user_id, req.user)) {
            return res.status(403).json({ error: 'Not allowed to edit this comment' });
        }

        cmt.comment = comment.trim();
        await photo.save();

        const updated = await fetchPhotoWithComments(req.params.photo_id);
        return res.status(200).json(shapePhoto(updated, req.user?._id || null));
    } catch (err) {
        console.error('updateComment error:', err);
        return res.status(500).send('Server error');
    }
}

// DELETE /commentsOfPhoto/:photo_id/:comment_id
export async function deleteComment(req, res) {
    try {
        const { photo_id: photoId, comment_id: commentId } = req.params;

        if (!isValidObjectId(photoId) || !isValidObjectId(commentId)) {
            return res.status(400).json({ error: "Invalid id" });
        }

        const photo = await Photo.findById(photoId);
        if (!photo) return res.status(404).json({ error: "Photo not found" });

        const cmt = photo.comments.id(commentId);
        if (!cmt) return res.status(404).json({ error: "Comment not found" });

        if (!isOwnerOrAdmin(cmt.user_id, req.user)) {
            return res.status(403).json({ error: "Not allowed to delete this comment" });
        }

        // ✅ FIX: stable way
        photo.comments.pull(commentId);
        await photo.save();

        const updated = await fetchPhotoWithComments(photoId);
        return res.status(200).json(shapePhoto(updated));
    } catch (err) {
        console.error("deleteComment error:", err);
        return res.status(500).json({ error: err.message || "Server error" });
    }
}


// POST /photos/:id/like  (toggle)
export async function toggleLike(req, res) {
    try {
        const photoId = req.params.id;
        if (!isValidObjectId(photoId)) {
            return res.status(400).json({ error: "Invalid photo id" });
        }

        const userId = req.user?._id;
        if (!userId) return res.sendStatus(401);

        const photo = await Photo.findById(photoId);
        if (!photo) return res.status(404).json({ error: "Photo not found" });


        if (!Array.isArray(photo.likes)) photo.likes = [];

        const idx = photo.likes.findIndex((x) => x.toString() === userId.toString());

        if (idx >= 0) {

            photo.likes.splice(idx, 1);
        } else {

            photo.likes.push(userId);
        }

        await photo.save();
        const updated = await fetchPhotoWithComments(photoId);
        return res.status(200).json(shapePhoto(updated, userId));
    } catch (err) {
        console.error("toggleLike error:", err);
        return res.status(500).send("Server error");
    }
}


// POST /commentsOfPhoto/:photo_id/:comment_id/like  (toggle)
export async function toggleCommentLike(req, res) {
    try {
        const { photo_id: photoId, comment_id: commentId } = req.params;

        if (!isValidObjectId(photoId) || !isValidObjectId(commentId)) {
            return res.status(400).json({ error: "Invalid id" });
        }

        const userId = req.user?._id;
        if (!userId) return res.sendStatus(401);

        const photo = await Photo.findById(photoId);
        if (!photo) return res.status(404).json({ error: "Photo not found" });

        const cmt = photo.comments.id(commentId);
        if (!cmt) return res.status(404).json({ error: "Comment not found" });

        if (!Array.isArray(cmt.likes)) cmt.likes = [];

        const idx = cmt.likes.findIndex((x) => x.toString() === userId.toString());
        if (idx >= 0) cmt.likes.splice(idx, 1);
        else cmt.likes.push(userId);

        await photo.save();

        const updated = await fetchPhotoWithComments(photoId);
        return res.status(200).json(shapePhoto(updated, userId));
    } catch (err) {
        console.error("toggleCommentLike error:", err);
        return res.status(500).send("Server error");
    }
}


