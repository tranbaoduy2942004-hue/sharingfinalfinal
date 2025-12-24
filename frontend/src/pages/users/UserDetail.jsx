// src/pages/users/UserDetail.jsx
import React, { useEffect, useMemo, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Typography, Paper, Button, Box, Chip, Stack, CircularProgress } from "@mui/material";
import { api, getUser } from "../../config/api";

const FONT_FAMILY = `"Roboto","Helvetica","Arial",sans-serif`;

export default function UserDetail() {
  const { userId } = useParams();
  const me = getUser();

  const [user, setUser] = useState(null);

  // friendStatus[userId] = { status: "...", requestId?: "..." }
  const [friendStatus, setFriendStatus] = useState({}); // only for this userId
  const [busy, setBusy] = useState({}); // busy[userId] or busy[requestId]
  const [loadingFriend, setLoadingFriend] = useState(false);

  const isSelf = useMemo(
    () => !!me?._id && String(me._id) === String(userId),
    [me?._id, userId]
  );

  useEffect(() => {
    let alive = true;

    (async () => {
      try {
        const data = await api.get(`/user/${userId}`);
        if (alive) setUser(data);
      } catch {
        if (alive) setUser(null);
      }
    })();

    return () => {
      alive = false;
    };
  }, [userId]);

  // Load friend status for this profile user
  useEffect(() => {
    if (!me?._id || !userId || isSelf) return;

    let alive = true;
    setLoadingFriend(true);

    api
      .get(`/friends/status?userIds=${userId}`)
      .then((data) => {
        if (!alive) return;
        // backend should return { [userId]: { status, requestId? } }
        setFriendStatus(data || {});
      })
      .catch(() => {
        if (!alive) return;
        setFriendStatus({});
      })
      .finally(() => {
        if (!alive) return;
        setLoadingFriend(false);
      });

    return () => {
      alive = false;
    };
  }, [me?._id, userId, isSelf]);

  const stopNav = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const chipBase = {
    fontFamily: FONT_FAMILY,
    fontWeight: 800,
    height: 28,
    borderRadius: 999,
    "& .MuiChip-label": { px: 1.25, lineHeight: 1 },
  };

  const rel = friendStatus?.[userId] || { status: "none" };

  const sendRequest = async (e) => {
    stopNav(e);
    if (!me?._id || isSelf) return;

    setBusy((p) => ({ ...p, [userId]: true }));

    // optimistic: show outgoing_pending immediately
    setFriendStatus((p) => ({
      ...p,
      [userId]: { status: "outgoing_pending", requestId: p?.[userId]?.requestId || null },
    }));

    try {
      const res = await api.post("/friends/requests", { toUserId: userId });

      if (res?.status === "friends") {
        setFriendStatus((p) => ({ ...p, [userId]: { status: "friends" } }));
      } else {
        setFriendStatus((p) => ({
          ...p,
          [userId]: {
            status: "outgoing_pending",
            requestId: res?.requestId || p?.[userId]?.requestId || null,
          },
        }));
      }
    } catch (err) {
      setFriendStatus((p) => ({ ...p, [userId]: { status: "none" } }));
      alert(err?.message || "Gửi lời mời thất bại");
    } finally {
      setBusy((p) => ({ ...p, [userId]: false }));
    }
  };

  const cancelRequest = async (e) => {
    stopNav(e);
    const requestId = friendStatus?.[userId]?.requestId;

    if (!requestId) {
      // fallback: try refetch status then revert
      try {
        const data = await api.get(`/friends/status?userIds=${userId}`);
        setFriendStatus((p) => ({ ...p, ...(data || {}) }));
      } catch {
        setFriendStatus((p) => ({ ...p, [userId]: { status: "none" } }));
      }
      return;
    }

    setBusy((p) => ({ ...p, [requestId]: true }));
    setFriendStatus((p) => ({ ...p, [userId]: { status: "none" } })); // optimistic

    try {
      await api.del(`/friends/requests/${requestId}`);
      setFriendStatus((p) => ({ ...p, [userId]: { status: "none" } }));
    } catch (err) {
      setFriendStatus((p) => ({
        ...p,
        [userId]: { status: "outgoing_pending", requestId },
      }));
      alert(err?.message || "Hủy lời mời thất bại");
    } finally {
      setBusy((p) => ({ ...p, [requestId]: false }));
    }
  };

  const acceptRequest = async (e) => {
    stopNav(e);
    const requestId = friendStatus?.[userId]?.requestId;
    if (!requestId) return;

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

  const declineRequest = async (e) => {
    stopNav(e);
    const requestId = friendStatus?.[userId]?.requestId;
    if (!requestId) return;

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

  const renderFriendChip = () => {
    if (!me?._id) return null;

    if (isSelf) {
      return (
        <Chip
          size="small"
          label="Bạn"
          onClick={stopNav}
          sx={{ ...chipBase, bgcolor: "grey.200", color: "text.primary" }}
        />
      );
    }

    if (loadingFriend) {
      return (
        <Stack direction="row" spacing={1} alignItems="center" onClick={stopNav}>
          <CircularProgress size={16} />
          <Typography variant="body2" color="text.secondary" sx={{ fontFamily: FONT_FAMILY }}>
            Đang tải quan hệ...
          </Typography>
        </Stack>
      );
    }

    if (rel.status === "friends") {
      return (
        <Chip
          size="small"
          label="Bạn bè"
          onClick={stopNav}
          sx={{ ...chipBase, bgcolor: "success.main", color: "common.white" }}
        />
      );
    }

    if (rel.status === "outgoing_pending") {
      const requestId = rel.requestId;
      const isBusy = !!busy[userId] || (requestId ? !!busy[requestId] : false);
      return (
        <Chip
          size="small"
          label={isBusy ? "..." : "Đã gửi"}
          clickable={!isBusy}
          onClick={cancelRequest}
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

    if (rel.status === "incoming_pending") {
      const requestId = rel.requestId;
      const isBusy = requestId ? !!busy[requestId] : false;
      return (
        <Stack direction="row" spacing={0.75} alignItems="center" onClick={stopNav}>
          <Chip
            size="small"
            label={isBusy ? "..." : "Chấp nhận"}
            clickable={!isBusy}
            onClick={acceptRequest}
            sx={{
              ...chipBase,
              bgcolor: "success.main",
              color: "common.white",
              opacity: isBusy ? 0.75 : 1,
            }}
          />
          <Chip
            size="small"
            label={isBusy ? "..." : "Từ chối"}
            clickable={!isBusy}
            onClick={declineRequest}
            sx={{
              ...chipBase,
              bgcolor: "grey.300",
              color: "text.primary",
              opacity: isBusy ? 0.75 : 1,
            }}
          />
        </Stack>
      );
    }

    // none
    const isBusySend = !!busy[userId];
    return (
      <Chip
        size="small"
        label={isBusySend ? "Đang gửi..." : "Kết bạn"}
        clickable={!isBusySend}
        onClick={sendRequest}
        sx={{
          ...chipBase,
          bgcolor: "primary.main",
          color: "common.white",
          opacity: isBusySend ? 0.75 : 1,
          "&:hover": { opacity: isBusySend ? 0.75 : 0.92 },
        }}
      />
    );
  };

  if (!user) return <div>Loading...</div>;

  return (
    <Paper
      sx={{
        p: { xs: 2, sm: 3 },
        borderRadius: 3,
        boxShadow: 2,
        fontFamily: FONT_FAMILY,
      }}
    >
      {/* Header: name + friend status */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 2,
          flexWrap: "wrap",
          mb: 2,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography
            variant="h4"
            sx={{
              fontFamily: FONT_FAMILY,
              fontWeight: 900,
              letterSpacing: "-0.3px",
              lineHeight: 1.1,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              maxWidth: { xs: "100%", sm: 680 },
            }}
            gutterBottom
          >
            {user.first_name} {user.last_name}
          </Typography>
        </Box>

        {/* Friend status chip(s) */}
        <Box sx={{ flexShrink: 0 }}>{renderFriendChip()}</Box>
      </Box>

      <Typography sx={{ fontFamily: FONT_FAMILY }}>Địa chỉ: {user.location}</Typography>
      <Typography sx={{ fontFamily: FONT_FAMILY }}>Nghề nghiệp: {user.occupation}</Typography>
      <Typography sx={{ fontFamily: FONT_FAMILY }}>Mô tả: {user.description}</Typography>

      <Button
        variant="contained"
        sx={{ mt: 2, fontFamily: FONT_FAMILY, fontWeight: 800, borderRadius: 2 }}
        component={Link}
        to={`/photos/${user._id}`}
      >
        Xem ảnh
      </Button>
    </Paper>
  );
}
