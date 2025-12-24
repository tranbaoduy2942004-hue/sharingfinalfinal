// src/pages/users/UserList.jsx
import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Typography,
  Paper,
  List,
  ListItemButton,
  Divider,
  Box,
  TextField,
  Chip,
  Stack,
  CircularProgress,
} from "@mui/material";
import useUserSummaries from "../../hooks/useUserSummaries";
import { api, getUser } from "../../config/api";

const FONT_FAMILY = `"Roboto","Helvetica","Arial",sans-serif`;

export default function UserList() {
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState(searchTerm);
  const navigate = useNavigate();
  const me = getUser();

  const { users, loading, getPhotoCount, getCommentCount, getShareCount } =
    useUserSummaries(debouncedSearchTerm);

  // friendStatus[userId] = { status: "...", requestId?: "..." }
  const [friendStatus, setFriendStatus] = useState({});
  const [busy, setBusy] = useState({}); // busy[userId] or busy[requestId]

  // debounce search
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearchTerm(searchTerm), 500);
    return () => clearTimeout(t);
  }, [searchTerm]);

  // load friend status for all listed users
  useEffect(() => {
    if (!me?._id || !users || users.length === 0) return;

    const ids = users
      .map((u) => u._id)
      .filter((id) => String(id) !== String(me._id));

    if (ids.length === 0) return;

    api
      .get(`/friends/status?userIds=${ids.join(",")}`)
      .then((data) => setFriendStatus(data || {}))
      .catch(() => setFriendStatus({}));
  }, [users, me?._id]);

  const stopNav = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleCommentBubbleClick = (e, userId) => {
    e.preventDefault();
    e.stopPropagation();
    navigate(`/comments/${userId}`);
  };

  // -------- FRIEND actions --------

  const sendRequest = async (e, userId) => {
    e.preventDefault();
    e.stopPropagation();

    setBusy((p) => ({ ...p, [userId]: true }));

    // Optimistic UI: show pending immediately
    setFriendStatus((p) => ({
      ...p,
      [userId]: { status: "outgoing_pending", requestId: p?.[userId]?.requestId || null },
    }));

    try {
      const res = await api.post("/friends/requests", { toUserId: userId });

      if (res?.status === "friends") {
        setFriendStatus((p) => ({ ...p, [userId]: { status: "friends" } }));
      } else {
        // IMPORTANT: backend should return requestId on create
        setFriendStatus((p) => ({
          ...p,
          [userId]: {
            status: "outgoing_pending",
            requestId: res?.requestId || p?.[userId]?.requestId || null,
          },
        }));
      }
    } catch (err) {
      // rollback
      setFriendStatus((p) => ({ ...p, [userId]: { status: "none" } }));
      alert(err?.message || "Gửi lời mời thất bại");
    } finally {
      setBusy((p) => ({ ...p, [userId]: false }));
    }
  };

  // NEW: cancel outgoing request (click "Đã gửi" again)
  const cancelRequest = async (e, userId) => {
    e.preventDefault();
    e.stopPropagation();

    const rel = friendStatus[userId];
    const requestId = rel?.requestId;

    if (!requestId) {
      // if missing requestId, force refresh status
      try {
        const data = await api.get(`/friends/status?userIds=${userId}`);
        setFriendStatus((p) => ({ ...p, ...(data || {}) }));
      } catch {
        // fallback: just revert UI
        setFriendStatus((p) => ({ ...p, [userId]: { status: "none" } }));
      }
      return;
    }

    setBusy((p) => ({ ...p, [requestId]: true }));

    // Optimistic: revert to none immediately
    setFriendStatus((p) => ({ ...p, [userId]: { status: "none" } }));

    try {
      await api.del(`/friends/requests/${requestId}`);
      setFriendStatus((p) => ({ ...p, [userId]: { status: "none" } }));
    } catch (err) {
      // rollback to outgoing_pending
      setFriendStatus((p) => ({
        ...p,
        [userId]: { status: "outgoing_pending", requestId },
      }));
      alert(err?.message || "Hủy lời mời thất bại");
    } finally {
      setBusy((p) => ({ ...p, [requestId]: false }));
    }
  };

  const acceptRequest = async (e, userId, requestId) => {
    e.preventDefault();
    e.stopPropagation();
    setBusy((p) => ({ ...p, [requestId]: true }));
    try {
      await api.post(`/friends/requests/${requestId}/accept`);
      setFriendStatus((p) => ({ ...p, [userId]: { status: "friends" } }));
    } catch (err) {
      alert(err?.message || "Chấp nhận thất bại");
    } finally {
      setBusy((p) => ({ ...p, [requestId]: false }));
    }
  };

  const declineRequest = async (e, userId, requestId) => {
    e.preventDefault();
    e.stopPropagation();
    setBusy((p) => ({ ...p, [requestId]: true }));
    try {
      await api.post(`/friends/requests/${requestId}/decline`);
      setFriendStatus((p) => ({ ...p, [userId]: { status: "none" } }));
    } catch (err) {
      alert(err?.message || "Từ chối thất bại");
    } finally {
      setBusy((p) => ({ ...p, [requestId]: false }));
    }
  };

  // -------- Style helpers --------

  const chipBase = {
    fontFamily: FONT_FAMILY,
    fontWeight: 800,
    height: 26,
    borderRadius: 999,
    "& .MuiChip-label": { px: 1.25, lineHeight: 1 },
  };

  const statChip = {
    ...chipBase,
    height: 28,
    fontWeight: 800,
  };

  const renderFriendActions = (user) => {
    if (!me?._id) return null;

    // self
    if (String(me._id) === String(user._id)) {
      return (
        <Chip
          size="small"
          label="Bạn"
          onClick={stopNav}
          sx={{
            ...chipBase,
            bgcolor: "grey.200",
            color: "text.primary",
          }}
        />
      );
    }

    const rel = friendStatus[user._id] || { status: "none" };

    if (rel.status === "friends") {
      return (
        <Chip
          size="small"
          label="Bạn bè"
          onClick={stopNav}
          sx={{
            ...chipBase,
            bgcolor: "success.main",
            color: "common.white",
          }}
        />
      );
    }

    // outgoing_pending: click again to cancel
    if (rel.status === "outgoing_pending") {
      const requestId = rel.requestId;
      const isBusy = !!busy[user._id] || (requestId ? !!busy[requestId] : false);

      return (
        <Chip
          size="small"
          label={isBusy ? "..." : "Đã gửi"}
          clickable={!isBusy}
          onClick={(e) => cancelRequest(e, user._id)}
          sx={{
            ...chipBase,
            bgcolor: "grey.300",
            color: "text.primary",
            cursor: isBusy ? "default" : "pointer",
            "&:hover": { opacity: isBusy ? 1 : 0.9 },
          }}
        />
      );
    }

    // incoming_pending
    if (rel.status === "incoming_pending") {
      const requestId = rel.requestId;
      const isBusy = !!busy[requestId];

      return (
        <Stack direction="row" spacing={0.75} alignItems="center" onClick={stopNav}>
          <Chip
            size="small"
            label={isBusy ? "..." : "Chấp nhận"}
            clickable={!isBusy}
            onClick={(e) => acceptRequest(e, user._id, requestId)}
            sx={{
              ...chipBase,
              bgcolor: "success.main",
              color: "common.white",
              opacity: isBusy ? 0.75 : 1,
              cursor: isBusy ? "default" : "pointer",
            }}
          />
          <Chip
            size="small"
            label={isBusy ? "..." : "Từ chối"}
            clickable={!isBusy}
            onClick={(e) => declineRequest(e, user._id, requestId)}
            sx={{
              ...chipBase,
              bgcolor: "grey.300",
              color: "text.primary",
              opacity: isBusy ? 0.75 : 1,
              cursor: isBusy ? "default" : "pointer",
            }}
          />
        </Stack>
      );
    }

    // none
    const isBusy = !!busy[user._id];
    return (
      <Chip
        size="small"
        label={isBusy ? "Đang gửi..." : "Kết bạn"}
        clickable={!isBusy}
        onClick={(e) => sendRequest(e, user._id)}
        sx={{
          ...chipBase,
          bgcolor: "primary.main",
          color: "common.white",
          opacity: isBusy ? 0.75 : 1,
          cursor: isBusy ? "default" : "pointer",
          "&:hover": { opacity: isBusy ? 0.75 : 0.92 },
        }}
      />
    );
  };

  // -------- Render --------

  return (
    <Paper
      sx={{
        p: { xs: 2, sm: 3 },
        borderRadius: 3,
        boxShadow: 2,
        maxWidth: 980,
        mx: "auto",
        fontFamily: FONT_FAMILY,
      }}
    >
      {/* Header */}
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: { xs: "stretch", sm: "center" },
          gap: 2,
          flexWrap: "wrap",
          mb: 2.5,
        }}
      >
        <Box>
          <Typography
            variant="h5"
            sx={{
              fontFamily: FONT_FAMILY,
              fontWeight: 800,
              letterSpacing: "-0.2px",
              lineHeight: 1.1,
            }}
          >
            Danh sách người dùng
          </Typography>

          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ mt: 0.75, fontFamily: FONT_FAMILY }}
          >
            Tìm kiếm nhanh và xem tổng số bài đăng / chia sẻ / bình luận.
          </Typography>
        </Box>

        <TextField
          size="small"
          label="Tìm kiếm"
          placeholder="Nhập tên..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          sx={{
            minWidth: { xs: "100%", sm: 360 },
            "& .MuiInputBase-root": { borderRadius: 2 },
            "& input": { fontFamily: FONT_FAMILY },
            "& label": { fontFamily: FONT_FAMILY },
          }}
        />
      </Box>

      {/* Loading */}
      {loading && (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, py: 2 }}>
          <CircularProgress size={18} />
          <Typography variant="body2" color="text.secondary" sx={{ fontFamily: FONT_FAMILY }}>
            Đang tải...
          </Typography>
        </Box>
      )}

      {!loading && (!users || users.length === 0) && (
        <Typography variant="body2" color="text.secondary" sx={{ py: 2, fontFamily: FONT_FAMILY }}>
          Không có người dùng phù hợp.
        </Typography>
      )}

      {/* List */}
      {!loading && users && users.length > 0 && (
        <List sx={{ p: 0 }}>
          {users.map((user) => {
            const photoCount = getPhotoCount(user._id);
            const commentCount = getCommentCount(user._id);
            const shareCount = getShareCount(user._id);

            return (
              <React.Fragment key={user._id}>
                <ListItemButton
                  component={Link}
                  to={`/users/${user._id}`}
                  sx={{
                    px: { xs: 1.25, sm: 2 },
                    py: 1.6,
                    borderRadius: 2.5,
                    alignItems: "center",
                    display: "flex",
                    gap: 2,
                    bgcolor: "background.paper",
                    border: "1px solid",
                    borderColor: "divider",
                    "&:hover": {
                      bgcolor: "grey.50",
                      boxShadow: 1,
                      transform: "translateY(-1px)",
                    },
                    transition: "all .12s ease",
                  }}
                >
                  {/* LEFT: name + friend */}
                  <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 1,
                        minWidth: 0,
                        flexWrap: "wrap",
                      }}
                    >
                      <Typography
                        sx={{
                          fontFamily: FONT_FAMILY,
                          fontWeight: 800,
                          letterSpacing: "-0.15px",
                          fontSize: "0.98rem",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          maxWidth: { xs: "100%", sm: 360 },
                        }}
                      >
                        {user.first_name} {user.last_name}
                      </Typography>

                      {renderFriendActions(user)}
                    </Box>

                    <Typography
                      sx={{
                        fontFamily: FONT_FAMILY,
                        fontSize: "0.75rem",
                        fontWeight: 500,
                        color: "text.secondary",
                        mt: 0.35,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        maxWidth: { xs: "100%", sm: 420 },
                      }}
                    >
                      {user.login_name || ""}
                    </Typography>
                  </Box>

                  {/* RIGHT: stats */}
                  <Stack
                    direction="row"
                    spacing={1}
                    alignItems="center"
                    sx={{
                      flexShrink: 0,
                      flexWrap: "wrap",
                      justifyContent: "flex-end",
                      rowGap: 1,
                    }}
                  >
                    <Chip
                      label={`Bài đăng: ${photoCount}`}
                      size="small"
                      onClick={stopNav}
                      sx={{
                        ...statChip,
                        bgcolor: "info.main",
                        color: "common.white",
                      }}
                    />

                    <Chip
                      label={`Bình luận: ${commentCount}`}
                      size="small"
                      clickable
                      onClick={(e) => handleCommentBubbleClick(e, user._id)}
                      sx={{
                        ...statChip,
                        bgcolor: "secondary.main",
                        color: "common.white",
                        "&:hover": { opacity: 0.92 },
                      }}
                    />

                    <Chip
                      label={`Chia sẻ: ${shareCount}`}
                      size="small"
                      onClick={stopNav}
                      sx={{
                        ...statChip,
                        bgcolor: "warning.main",
                        color: "common.white",
                      }}
                    />
                  </Stack>
                </ListItemButton>

                <Divider sx={{ my: 1.1, opacity: 0.35 }} />
              </React.Fragment>
            );
          })}
        </List>
      )}
    </Paper>
  );
}
