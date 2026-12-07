/* Supabase-backed sign-in and opt-in public leaderboard. */
(() => {
  const $ = (id) => document.getElementById(id);
  const status = (message) => { const node = $("member-status"); if (node) node.textContent = message || ""; };
  let client = null;
  let activeUser = null;
  let timer = 0;
  let loading = false;
  let started = false;
  let loadedUserId = null;
  let leaderboardRefreshAt = 0;
  let leaderboardLoading = false;
  const week = () => typeof window.wk === "function" ? String(window.wk()) : "";
  const state = () => typeof window.getMemberState === "function" ? window.getMemberState() || {} : {};
  const profileNameKey = (userId) => `leaderboard-pending-profile-name:${userId}`;
  const pendingProfileName = () => activeUser ? localStorage.getItem(profileNameKey(activeUser.id)) || "" : "";
  let syncPending = false;

  function publishProfileName(name) {
    if (!activeUser || !name) return;
    localStorage.setItem(profileNameKey(activeUser.id), name);
    queueSync();
  }

  function setSignedIn(user) {
    const previousId = activeUser?.id || null;
    activeUser = user || null;
    if (typeof window.setMemberStatus === "function") window.setMemberStatus(activeUser?.id || null);
    const loggedIn = Boolean(activeUser);
    if (previousId !== activeUser?.id) {
      leaderboardRefreshAt = 0;
      leaderboardLoading = false;
    }
    if ($("member-fields")) $("member-fields").style.display = loggedIn ? "none" : "block";
    if ($("member-signin-buttons")) $("member-signin-buttons").style.display = loggedIn ? "none" : "flex";
    if ($("member-signed-in")) $("member-signed-in").style.display = loggedIn ? "block" : "none";
    if ($("member-summary")) $("member-summary").textContent = loggedIn
      ? "Đã đăng nhập. Bạn có thể cập nhật tên hiển thị trên bảng xếp hạng từ Hồ sơ."
      : "Đăng nhập để đồng bộ điểm học và xem bảng xếp hạng.";
    if (loggedIn) {
      status("Đã đăng nhập. Đang khôi phục tiến độ học riêng tư...");
      if (loadedUserId !== activeUser.id) {
        loadedUserId = activeUser.id;
        restoreProgress();
      }
      if ($("member-leaderboard")) window.setTimeout(() => refreshLeaderboard(true), 0);
    } else {
      loadedUserId = null;
      if (typeof window.lbd === "function" && $("member-leaderboard")) window.lbd();
    }
  }

  async function loadSupabase() {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
      script.onload = resolve; script.onerror = reject;
      document.head.appendChild(script);
    });
  }
  async function start() {
    if (started) return;
    started = true;
    try {
      if (!window.supabase?.createClient) await loadSupabase();
      const configResponse = await fetch("/api/config", { cache: "no-store" });
      const config = await configResponse.json();
      if (!config.enabled || !window.supabase?.createClient) {
        status("Tài khoản online chưa được cấu hình trên Cloudflare Pages.");
        return;
      }
      client = window.supabase.createClient(config.url, config.key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
      if (!window.__memberLeaderboardTimer) {
        window.__memberLeaderboardTimer = window.setInterval(refreshLeaderboardIfDue, 60_000);
        document.addEventListener("visibilitychange", refreshLeaderboardIfDue);
      }
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      setSignedIn(data.session?.user || null);
      client.auth.onAuthStateChange((_event, session) => setSignedIn(session?.user || null));
    } catch (error) {
      status("Không kết nối được Supabase. Hãy kiểm tra cấu hình và thử tải lại.");
      console.warn("Supabase initialization failed", error?.message || error);
    }
  }

  async function auth(action) {
    if (!client) { status("Supabase chưa được cấu hình."); return; }
    if (action === "signout") {
      const { error } = await client.auth.signOut();
      if (error) status("Đăng xuất chưa thành công. Hãy thử lại.");
      else status("Đã đăng xuất.");
      return;
    }
    const email = ($("member-email")?.value || "").trim();
    const password = $("member-password")?.value || "";
    if (!email || !password) { status("Nhập email và mật khẩu để tiếp tục."); return; }
    if (password.length < 8) { status("Mật khẩu cần có ít nhất 8 ký tự."); return; }
    status("Đang kết nối...");
    let result;
    try {
      result = action === "signup"
        ? await client.auth.signUp({ email, password })
        : await client.auth.signInWithPassword({ email, password });
    } catch {
      status("Dịch vụ đăng nhập chưa phản hồi. Hãy thử lại sau.");
      return;
    }
    if (result.error) {
      const code = String(result.error.code || "").toLowerCase();
      const message = String(result.error.message || "").toLowerCase();
      if (action === "signup" && (code.includes("already") || message.includes("already registered") || message.includes("already been registered"))) {
        status("Email này đã có tài khoản. Hãy dùng nút Đăng nhập.");
      } else if (action === "signup" && (code.includes("weak_password") || message.includes("password"))) {
        status("Mật khẩu cần có ít nhất 8 ký tự và khó đoán hơn.");
      } else if (action === "signup" && (code.includes("email") || message.includes("email"))) {
        status("Email chưa đúng định dạng hoặc chưa được hệ thống chấp nhận.");
      } else if (action !== "signup" && (code === "email_not_confirmed" || message.includes("email not confirmed"))) {
        status("Hãy mở email xác nhận tài khoản trước khi đăng nhập.");
      } else if (action !== "signup" && (code === "invalid_credentials" || message.includes("invalid login credentials"))) {
        status("Email hoặc mật khẩu chưa đúng.");
      } else {
        status(action === "signup" ? "Chưa tạo được tài khoản. Hãy kiểm tra email hoặc thử lại sau." : "Chưa đăng nhập được. Hãy kiểm tra thông tin rồi thử lại.");
      }
      return;
    }
    if (action === "signup" && result.data.user && Array.isArray(result.data.user.identities) && result.data.user.identities.length === 0) {
      status("Email này đã có tài khoản. Hãy dùng nút Đăng nhập.");
      return;
    }
    if (action === "signup" && !result.data.user) {
      status("Chưa tạo được tài khoản. Hãy thử lại bằng một email khác.");
      return;
    }
    if (action === "signup" && !result.data.session) {
      status("Đã tạo tài khoản. Hãy mở email xác nhận, sau đó quay lại bấm Đăng nhập.");
      return;
    }
    setSignedIn(result.data.user);
  }

  function queueSync() {
    clearTimeout(timer);
    if (!activeUser || !client) return;
    if (loading) { syncPending = true; return; }
    timer = setTimeout(syncProfile, 800);
  }

  function privateLearningState() {
    const copy = { ...state() };
    delete copy.name;
    delete copy.unit;
    delete copy.avPhoto;
    return copy;
  }

  async function restoreProgress() {
    if (!activeUser || !client) return;
    loading = true;
    try {
      const { data, error } = await client.from("member_progress")
        .select("learning_state").eq("user_id", activeUser.id).maybeSingle();
      if (error) throw error;
      if (data?.learning_state && typeof data.learning_state === "object") {
        const current = state();
        const profile = { name: current.name, unit: current.unit, avPhoto: current.avPhoto };
        const merged = { ...current, ...data.learning_state, ...profile };
        if (JSON.stringify(current) !== JSON.stringify(merged)) {
          if (typeof window.restoreMemberState === "function") {
            window.restoreMemberState(merged);
          } else {
            localStorage.setItem("me", JSON.stringify(merged));
          }
        }
        status("Đã khôi phục tiến độ học.");
      } else status("Tiến độ trên thiết bị sẽ được lưu riêng vào tài khoản này.");
    } catch (error) {
      status("Chưa khôi phục được tiến độ. Hãy kiểm tra bảng member_progress trong Supabase.");
      console.warn("Learning progress restore failed", error?.message || error);
    } finally {
      loading = false;
      queueSync();
    }
  }

  async function syncProfile() {
    if (!activeUser || !client || loading) return;
    const userId = activeUser.id;
    const profileName = pendingProfileName();
    syncPending = false;
    loading = true;
    const s = state();
    const thisWeek = week();
    const scores = {
      avatar: String(s.av || "🙂").slice(0, 12),
      xp: Math.max(0, Math.floor(Number(s.xp) || 0)),
      weekly_xp: s.wk === thisWeek ? Math.max(0, Math.floor(Number(s.wxp) || 0)) : 0,
      week_key: thisWeek,
      lao_xp: Math.max(0, Math.floor(Number(s.laoXP) || 0)),
      lao_weekly_xp: s.laoWk === thisWeek ? Math.max(0, Math.floor(Number(s.laoWxp) || 0)) : 0,
      lao_week_key: thisWeek,
      streak: Math.max(0, Math.floor(Number(s.streak) || 0)),
      updated_at: new Date().toISOString()
    };
    try {
      const leaderboard = client.from("member_scores");
      const scoreRequest = profileName
        ? saveLeaderboardProfile(userId, profileName, scores)
        : leaderboard.update(scores).eq("user_id", userId);
      const [progressResult, scoreResult] = await Promise.all([
        client.from("member_progress").upsert({
          user_id: userId,
          learning_state: privateLearningState(),
          updated_at: new Date().toISOString()
        }, { onConflict: "user_id" }),
        scoreRequest
      ]);
      const { error } = scoreResult;
      if (error) throw error;
      const key = profileNameKey(userId);
      if (profileName && localStorage.getItem(key) === profileName) {
        localStorage.removeItem(key);
        if (activeUser?.id === userId) window.toast?.("Đã cập nhật tên trên bảng xếp hạng.");
      }
      if (progressResult.error) throw progressResult.error;
      if (activeUser?.id === userId && $("member-leaderboard")) await refreshLeaderboard(true);
    } catch (error) {
      if (profileName && activeUser?.id === userId && localStorage.getItem(profileNameKey(userId)) === profileName) {
        window.toast?.("Chưa cập nhật được bảng xếp hạng. Mở lại ứng dụng để thử lại.");
      }
      console.warn("Score sync failed", error?.message || error);
    } finally {
      loading = false;
      if (syncPending) queueSync();
    }
  }

  async function saveLeaderboardProfile(userId, name, scores) {
    const fields = { ...scores, nickname: name };
    // Update only mutable columns. An upsert also requests UPDATE on user_id.
    const update = () => client.from("member_scores").update(fields).eq("user_id", userId);
    const existing = await update().select("user_id");
    if (existing.error || existing.data?.length) return existing;

    const inserted = await client.from("member_scores").insert({ ...fields, user_id: userId });
    if (inserted.error?.code === "23505") return update();
    return inserted;
  }

  function refreshLeaderboardIfDue() {
    if (document.visibilityState !== "visible" || !activeUser || !$("member-leaderboard")) return;
    if (Date.now() - leaderboardRefreshAt >= 60 * 60 * 1000) refreshLeaderboard(true);
  }

  async function refreshLeaderboard(force = false) {
    if (!client || !activeUser) return;
    if (leaderboardLoading) return;
    if (!$("member-leaderboard")) return;
    if (!force && Date.now() - leaderboardRefreshAt < 60 * 60 * 1000) return;
    leaderboardLoading = true;
    const context = typeof window.getBoardContext === "function" ? window.getBoardContext() : { course: "en", period: "xp" };
    const lao = context.course === "lo";
    const weekColumn = lao ? "lao_week_key" : "week_key";
    const scoreColumn = lao ? (context.period === "w" ? "lao_weekly_xp" : "lao_xp") : (context.period === "w" ? "weekly_xp" : "xp");
    try {
      let query = client.from("member_scores")
        .select("user_id,nickname,avatar,xp,weekly_xp,week_key,lao_xp,lao_weekly_xp,lao_week_key,streak")
        .not("nickname", "is", null).neq("nickname", "")
        .order(scoreColumn, { ascending: false }).limit(20);
      if (context.period === "w") query = query.eq(weekColumn, week());
      const { data, error } = await query;
      if (error) throw error;
      if (!$("member-leaderboard")) return;
      leaderboardRefreshAt = Date.now();
      const rows = (data || []).map((row) => ({
        id: row.user_id, nick: row.nickname, av: row.avatar, xp: row.xp,
        wxp: row.weekly_xp, wk: row.week_key, laoXP: row.lao_xp,
        laoWxp: row.lao_weekly_xp, laoWk: row.lao_week_key, streak: row.streak
      }));
      if (typeof window.setLeaderboardRows === "function") window.setLeaderboardRows(rows, lao ? "lo" : "en");
      if (typeof window.lbd === "function") window.lbd();
    } catch (error) {
      status("Chưa tải được bảng xếp hạng. Hãy kiểm tra bảng member_scores trong Supabase.");
      console.warn("Leaderboard query failed", error?.message || error);
    } finally { leaderboardLoading = false; }
  }

  function open() {
    if ($("member-dialog")) $("member-dialog").style.display = "flex";
    if (activeUser) status("Đã đăng nhập. Mở Hồ sơ để cập nhật tên trên bảng xếp hạng.");
  }
  function close() { if ($("member-dialog")) $("member-dialog").style.display = "none"; }

  window.MemberCloud = { open, close, auth, queueSync, publishProfileName, manager: () => status("Chức năng quản lý dành riêng cho chủ ứng dụng.") };
  window.refreshLeaderboard = refreshLeaderboard;
  window.addEventListener("DOMContentLoaded", start, { once: true });
  if (document.readyState !== "loading") start();
})();
