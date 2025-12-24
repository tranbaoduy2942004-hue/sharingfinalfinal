import { useEffect, useState } from "react";
import { api } from "../config/api";

export default function useUserSummaries(searchTerm = "") {
  const [users, setUsers] = useState(null);
  const [allPhotos, setAllPhotos] = useState([]);
  const [shareMap, setShareMap] = useState({}); // ✅ thêm
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;

    (async () => {
      try {
        setLoading(true);
        setError("");

        const data = await api.get(
          searchTerm
            ? `/user/search?name=${encodeURIComponent(searchTerm)}`
            : "/user/list"
        );

        if (!alive) return;
        setUsers(data);

        // 1) load photos (để đếm posts + comments)
        if (data && data.length > 0) {
          const arrays = await Promise.all(
            data.map((u) => api.get(`/photosOfUser/${u._id}`).catch(() => []))
          );
          if (!alive) return;
          setAllPhotos(arrays.flat());
        } else {
          setAllPhotos([]);
        }

        // 2) ✅ load share count cho từng user
        if (data && data.length > 0) {
          const pairs = await Promise.all(
            data.map(async (u) => {
              try {
                const r = await api.get(`/shareCount/${u._id}`);
                return [String(u._id), r?.shareCount || 0];
              } catch {
                return [String(u._id), 0];
              }
            })
          );
          if (!alive) return;
          setShareMap(Object.fromEntries(pairs));
        } else {
          setShareMap({});
        }
      } catch (err) {
        if (!alive) return;
        setError(err?.message || "Failed to load users");
        setUsers([]);
        setAllPhotos([]);
        setShareMap({});
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [searchTerm]);

  const getPhotoCount = (userId) =>
    allPhotos.filter((p) => String(p.user_id) === String(userId)).length;

  const getCommentCount = (userId) => {
    let count = 0;
    allPhotos.forEach((p) => {
      const comments = p.comments || [];
      count += comments.filter((c) => String(c.user?._id || c.user_id) === String(userId)).length;
    });
    return count;
  };

  // ✅ shareCount lấy từ backend SharePost
  const getShareCount = (userId) => shareMap[String(userId)] || 0;

  return { users, loading, error, getPhotoCount, getCommentCount, getShareCount };
}
