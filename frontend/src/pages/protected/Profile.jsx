// src/pages/protected/Profile.jsx
import React, { useCallback, useEffect, useState } from "react";
import {
  Paper,
  Typography,
  Box,
  CardMedia,
  Button,
  TextField,
} from "@mui/material";
import { api, getUser, imageUrl, updateAuthUser } from "../../config/api";
import PhotoComments from "../../components/comments/PhotoComments";
import { formatDate } from "../../utils/format";

export default function Profile() {
  const authUser = getUser();

  const [detail, setDetail] = useState(null);

  // NOTE: posts = timeline (bao gồm photo bạn upload + share post)
  const [posts, setPosts] = useState(null);

  const [deleting, setDeleting] = useState({});
  const [deletingShare, setDeletingShare] = useState({});

  const [newPassword, setNewPassword] = useState("");
  const [newPasswordConfirm, setNewPasswordConfirm] = useState("");
  const [oldPassword, setOldPassword] = useState("");
  const [showPwForm, setShowPwForm] = useState(false);

  const [editingProfile, setEditingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({
    first_name: "",
    last_name: "",
    location: "",
    occupation: "",
    description: "",
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // -----------------------------
  // Helpers
  // -----------------------------
  const normalizePost = useCallback((p) => {
    if (!p) return null;

    // post share sẽ có p.photo (ảnh gốc)
    if (p.type === "share") {
      const photo = p.photo || null;
      return {
        ...p,
        type: "share",
        caption: typeof p.caption === "string" ? p.caption : "",
        date_time: p.date_time || p.createdAt || new Date().toISOString(),
        photo: photo
          ? {
              ...photo,
              comments: Array.isArray(photo.comments) ? photo.comments : [],
            }
          : null,
      };
    }

    // post photo (ảnh upload)
    return {
      ...p,
      type: p.type || "photo",
      comments: Array.isArray(p.comments) ? p.comments : [],
      date_time: p.date_time || p.createdAt || new Date().toISOString(),
    };
  }, []);

  const getPhotoFromPost = useCallback(
    (post) => (post?.type === "share" ? post.photo : post),
    []
  );

  // Upsert photo (khi upload mới) vào timeline
  const upsertPhotoIntoTimeline = useCallback(
    (photo) => {
      const normalizedPhoto = normalizePost({ ...photo, type: "photo" });
      if (!normalizedPhoto?._id) return;

      setPosts((prev) => {
        const list = prev || [];
        const idx = list.findIndex(
          (x) => x.type !== "share" && x._id === normalizedPhoto._id
        );
        if (idx >= 0) {
          const next = [...list];
          next[idx] = normalizedPhoto;
          return next;
        }
        // prepend cho giống Facebook: mới nhất lên đầu
        return [normalizedPhoto, ...list];
      });
    },
    [normalizePost]
  );

  // Update photo data trong timeline (khi edit/delete comment)
  const updatePhotoInTimeline = useCallback(
    (updatedPhoto) => {
      if (!updatedPhoto?._id) return;

      setPosts((prev) => {
        const list = prev || [];
        return list.map((post) => {
          if (post.type === "share") {
            // update ảnh gốc trong share post
            if (post.photo?._id === updatedPhoto._id) {
              return normalizePost({
                ...post,
                photo: { ...post.photo, ...updatedPhoto },
              });
            }
            return post;
          }

          // update ảnh upload
          if (post._id === updatedPhoto._id) {
            return normalizePost({ ...post, ...updatedPhoto, type: "photo" });
          }

          return post;
        });
      });
    },
    [normalizePost]
  );

  const canDeletePhoto = useCallback(
    (photo) => {
      if (!authUser?._id || !photo) return false;
      const ownerId = photo.user_id?._id || photo.user_id;
      return authUser.role === "admin" || String(ownerId) === authUser._id;
    },
    [authUser?._id, authUser?.role]
  );

  // -----------------------------
  // Load user detail
  // -----------------------------
  useEffect(() => {
    if (!detail) return;
    setProfileForm({
      first_name: detail.first_name || "",
      last_name: detail.last_name || "",
      location: detail.location || "",
      occupation: detail.occupation || "",
      description: detail.description || "",
    });
  }, [detail]);

  useEffect(() => {
    let alive = true;
    if (!authUser?._id) return;

    (async () => {
      try {
        const u = await api.get(`/user/${authUser._id}`);
        if (alive) setDetail(u);
      } catch {
        if (alive) setDetail(null);
      }
    })();

    return () => {
      alive = false;
    };
  }, [authUser?._id]);

  // -----------------------------
  // Load timeline (photos + shares) giống Facebook
  // -----------------------------
  useEffect(() => {
    let alive = true;
    if (!authUser?._id) return;

    (async () => {
      try {
        const data = await api.get(`/profilePosts/${authUser._id}`);
        if (!alive) return;
        const list = Array.isArray(data) ? data : [];
        setPosts(list.map(normalizePost).filter(Boolean));
      } catch {
        if (alive) setPosts([]);
      }
    })();

    return () => {
      alive = false;
    };
  }, [authUser?._id, normalizePost]);

  // -----------------------------
  // Listen event upload photo -> prepend timeline
  // -----------------------------
  useEffect(() => {
    if (!authUser?._id) return undefined;

    const handleUploaded = (e) => {
      const photo = e.detail;
      if (!photo) return;
      const ownerId = photo.user_id?._id || photo.user_id;
      if (String(ownerId) !== String(authUser._id)) return;
      upsertPhotoIntoTimeline(photo);
    };

    window.addEventListener("photouploaded", handleUploaded);
    return () => window.removeEventListener("photouploaded", handleUploaded);
  }, [authUser?._id, upsertPhotoIntoTimeline]);

  // OPTIONAL: nếu bạn có bắn event khi share xong từ trang khác
  // window.dispatchEvent(new CustomEvent("sharedpostcreated", { detail: sharePost }))
  useEffect(() => {
    const onShared = (e) => {
      const sharePost = e.detail;
      const normalized = normalizePost(sharePost);
      if (!normalized?._id) return;

      setPosts((prev) => [normalized, ...(prev || [])]);
    };
    window.addEventListener("sharedpostcreated", onShared);
    return () => window.removeEventListener("sharedpostcreated", onShared);
  }, [normalizePost]);

  // -----------------------------
  // Actions
  // -----------------------------
  const handleDeletePhoto = async (photoId) => {
    if (!window.confirm("Delete this photo?")) return;

    setDeleting((p) => ({ ...p, [photoId]: true }));
    try {
      await api.del(`/photos/${photoId}`);

      // remove khỏi timeline: chỉ remove post photo, share post vẫn có thể trỏ tới ảnh đã xóa -> backend sẽ trả null, nhưng ở đây ta remove luôn share liên quan nếu muốn.
      setPosts((prev) =>
        (prev || []).filter((post) => {
          if (post.type === "share") return post.photo?._id !== photoId;
          return post._id !== photoId;
        })
      );
    } catch (e) {
      alert(e.message);
    } finally {
      setDeleting((p) => ({ ...p, [photoId]: false }));
    }
  };

  const handleUnshare = async (shareId) => {
    if (!window.confirm("Bỏ chia sẻ bài này?")) return;

    setDeletingShare((p) => ({ ...p, [shareId]: true }));
    try {
      await api.del(`/shares/${shareId}`);
      setPosts((prev) => (prev || []).filter((x) => x._id !== shareId));
    } catch (e) {
      alert(e.message);
    } finally {
      setDeletingShare((p) => ({ ...p, [shareId]: false }));
    }
  };

  // edit comment
  const handleEditComment = async (photoId, commentId, text) => {
    const updatedPhoto = await api.put(
      `/commentsOfPhoto/${photoId}/${commentId}`,
      { comment: text }
    );
    updatePhotoInTimeline(updatedPhoto);
  };

  const handleDeleteComment = async (photoId, commentId) => {
    const updatedPhoto = await api.del(
      `/commentsOfPhoto/${photoId}/${commentId}`
    );
    updatePhotoInTimeline(updatedPhoto);
  };

  // change password
  const changePassword = async () => {
    if (newPassword !== newPasswordConfirm) {
      alert("Mật khẩu mới không khớp.");
      return;
    }
    try {
      await api.post("/user/change-password", {
        userId: authUser._id,
        oldPassword,
        newPassword,
      });
      alert("Đổi mật khẩu thành công.");
      setOldPassword("");
      setNewPassword("");
      setNewPasswordConfirm("");
    } catch (err) {
      alert(err.message);
    }
  };

  // save profile
  const saveProfile = async () => {
    setSavingProfile(true);
    try {
      const updated = await api.put(`/user/${authUser._id}`, profileForm);
      setDetail(updated);
      updateAuthUser(updated);
      setEditingProfile(false);
      alert("Cập nhật hồ sơ thành công");
    } catch (err) {
      alert(err.message || "Cập nhật thất bại");
    } finally {
      setSavingProfile(false);
    }
  };

  // -----------------------------
  // Render
  // -----------------------------
  if (!authUser?._id) {
    return <Typography>Đăng nhập để xem hồ sơ của bạn.</Typography>;
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <Paper sx={{ p: 3, borderRadius: 3, boxShadow: 2 }}>
        <Box
          sx={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 2,
            flexWrap: "wrap",
          }}
        >
          <Box>
            <Typography variant="h5" gutterBottom>
              Hồ sơ của bạn
            </Typography>

            <Typography variant="subtitle1">
              Xin chào,&nbsp;
              <b>
                {authUser?.first_name} {authUser?.last_name}
              </b>{" "}
              ({authUser?.role || "user"})
            </Typography>
          </Box>

          <Box sx={{ display: "flex", gap: 1 }}>
            <Button
              variant="contained"
              onClick={() => setShowPwForm((v) => !v)}
              sx={{ whiteSpace: "nowrap" }}
            >
              {showPwForm ? "Đóng" : "Đổi mật khẩu"}
            </Button>

            <Button
              variant="outlined"
              onClick={() => setEditingProfile((p) => !p)}
            >
              {editingProfile ? "Hủy sửa" : "Sửa hồ sơ"}
            </Button>
          </Box>
        </Box>

        {/* Password form */}
        {showPwForm && (
          <Box
            sx={{
              mt: 2,
              display: "flex",
              flexDirection: "column",
              gap: 1,
              maxWidth: 420,
              ml: "auto",
            }}
          >
            <input
              type="password"
              placeholder="Mật khẩu cũ"
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              style={{ padding: 8, fontSize: 16 }}
            />
            <input
              type="password"
              placeholder="Mật khẩu mới"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              style={{ padding: 8, fontSize: 16 }}
            />
            <input
              type="password"
              placeholder="Xác nhận mật khẩu mới"
              value={newPasswordConfirm}
              onChange={(e) => setNewPasswordConfirm(e.target.value)}
              style={{ padding: 8, fontSize: 16 }}
            />

            <Box sx={{ display: "flex", gap: 1, justifyContent: "flex-end" }}>
              <Button
                variant="outlined"
                onClick={() => {
                  setShowPwForm(false);
                  setOldPassword("");
                  setNewPassword("");
                  setNewPasswordConfirm("");
                }}
              >
                Hủy
              </Button>

              <Button variant="contained" onClick={changePassword}>
                Lưu
              </Button>
            </Box>
          </Box>
        )}

        {/* Edit profile form */}
        {editingProfile && (
          <Box
            sx={{
              mt: 2,
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
              gap: 2,
            }}
          >
            <TextField
              label="Họ"
              value={profileForm.first_name}
              onChange={(e) =>
                setProfileForm((p) => ({ ...p, first_name: e.target.value }))
              }
            />
            <TextField
              label="Tên"
              value={profileForm.last_name}
              onChange={(e) =>
                setProfileForm((p) => ({ ...p, last_name: e.target.value }))
              }
            />
            <TextField
              label="Địa chỉ"
              value={profileForm.location}
              onChange={(e) =>
                setProfileForm((p) => ({ ...p, location: e.target.value }))
              }
            />
            <TextField
              label="Nghề nghiệp"
              value={profileForm.occupation}
              onChange={(e) =>
                setProfileForm((p) => ({ ...p, occupation: e.target.value }))
              }
            />
            <TextField
              label="Mô tả"
              value={profileForm.description}
              onChange={(e) =>
                setProfileForm((p) => ({ ...p, description: e.target.value }))
              }
              multiline
              minRows={3}
              sx={{ gridColumn: { xs: "1 / -1" } }}
            />

            <Box
              sx={{
                gridColumn: { xs: "1 / -1" },
                display: "flex",
                justifyContent: "flex-end",
                gap: 1,
              }}
            >
              <Button
                variant="contained"
                onClick={saveProfile}
                disabled={savingProfile}
              >
                {savingProfile ? "Đang lưu..." : "Lưu"}
              </Button>
            </Box>
          </Box>
        )}

        {/* Detail user */}
        {detail && (
          <Box
            sx={{
              mt: 2,
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
              gap: 1.5,
            }}
          >
            <Typography>Địa chỉ: {detail.location || "—"}</Typography>
            <Typography>Nghề nghiệp: {detail.occupation || "—"}</Typography>
            <Typography>Mô tả: {detail.description || "—"}</Typography>
            <Typography>Tên đăng nhập: {detail.login_name}</Typography>
          </Box>
        )}
      </Paper>

      {/* Timeline */}
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          gap: 2,
          alignItems: "center",
        }}
      >
        <Typography variant="h6" sx={{ alignSelf: "flex-start" }}>
          Dòng thời gian của bạn
        </Typography>

        {posts === null && <Typography>Đang tải...</Typography>}
        {posts?.length === 0 && <Typography>Chưa có bài nào.</Typography>}

        {posts?.map((post) => {
          const photo = getPhotoFromPost(post);
          if (!photo) {
            return (
              <Paper
                key={post._id}
                sx={{
                  p: 2,
                  borderRadius: 3,
                  boxShadow: 1,
                  display: "flex",
                  flexDirection: "column",
                  gap: 1,
                  width: "100%",
                  maxWidth: 780,
                }}
              >
                <Typography color="error">
                  Ảnh gốc không còn tồn tại hoặc đã bị xóa.
                </Typography>

                {post.type === "share" && (
                  <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
                    <Button
                      size="small"
                      color="error"
                      variant="outlined"
                      onClick={() => handleUnshare(post._id)}
                      disabled={!!deletingShare[post._id]}
                    >
                      Bỏ chia sẻ
                    </Button>
                  </Box>
                )}
              </Paper>
            );
          }

          return (
            <Paper
              key={post._id}
              sx={{
                p: 2,
                borderRadius: 3,
                boxShadow: 1,
                display: "flex",
                flexDirection: "column",
                gap: 1,
                width: "100%",
                maxWidth: 780,
              }}
            >
              {/* Header: time + actions */}
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 1,
                  flexWrap: "wrap",
                }}
              >
                <Box>
                  {post.type === "share" && (
                    <Typography variant="subtitle2">
                      Bạn đã chia sẻ một ảnh
                    </Typography>
                  )}

                  <Typography variant="caption">
                    {photo?.date_time ? formatDate(photo.date_time) : ""}
                  </Typography>
                </Box>

                <Box sx={{ display: "flex", gap: 1 }}>
                  {/* Unshare */}
                  {post.type === "share" && (
                    <Button
                      size="small"
                      color="error"
                      variant="outlined"
                      onClick={() => handleUnshare(post._id)}
                      disabled={!!deletingShare[post._id]}
                    >
                      Bỏ chia sẻ
                    </Button>
                  )}

                  {/* Delete photo (only for photo posts or admin/owner) */}
                  {post.type !== "share" && canDeletePhoto(photo) && (
                    <Button
                      size="small"
                      color="error"
                      variant="outlined"
                      onClick={() => handleDeletePhoto(photo._id)}
                      disabled={!!deleting[photo._id]}
                    >
                      Xóa
                    </Button>
                  )}
                </Box>
              </Box>

              {/* Share caption */}
              {post.type === "share" && post.caption ? (
                <Typography sx={{ mt: 0.5 }}>{post.caption}</Typography>
              ) : null}

              <CardMedia
                component="img"
                image={imageUrl(photo.file_name)}
                alt={photo.file_name}
                sx={{
                  width: "100%",
                  height: { xs: 260, sm: 340, md: 420 },
                  objectFit: "contain",
                  borderRadius: 2,
                  bgcolor: "grey.100",
                }}
              />

              <PhotoComments
                photoId={photo._id}
                comments={Array.isArray(photo.comments) ? photo.comments : []}
                currentUser={authUser}
                onEditComment={handleEditComment}
                onDeleteComment={handleDeleteComment}
              />
            </Paper>
          );
        })}
      </Box>
    </Box>
  );
}
