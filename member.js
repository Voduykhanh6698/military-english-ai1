/* Supabase-backed sign-in and opt-in public leaderboard. */
(() => {
  const $ = (id) => document.getElementById(id);
  const status = (message) => { const node = $("member-status"); if (node) node.textContent = message || ""; };
  let client = null;
  let activeUser = null;
  let timer = 0;
  let loading = false;
  let started = false;
  let accountVersion = 0;
  let progressReady = false;
  let accountName = "";
  let accountUnit = "";
  let leaderboardRefreshAt = 0;
  let leaderboardLoading = false;
  const week = () => typeof window.wk === "function" ? String(window.wk()) : "";
  const state = () => typeof window.getMemberState === "function" ? window.getMemberState() || {} : {};
  const profileNameKey = (userId) => `leaderboard-pending-profile-name:${userId}`;
  const pendingProfileName = () => activeUser ? localStorage.getItem(profileNameKey(activeUser.id)) || "" : "";
  let syncPending = false;

  const cleanName = (value) => typeof value === "string" ? value.trim().slice(0, 20) : "";
  const signupName = () => $("member-display-name");

  function updateLegacyNameForm() {
    const form = $("member-legacy-name");
    if (form) form.hidden = !activeUser || !progressReady || Boolean(accountName);
  }

  async function saveAccountName() {
    if (!activeUser || !progressReady || accountName) return;
    await saveAccountProfile($("member-existing-name")?.value, "");
  }

  async function saveAccountProfile(value, unitValue) {
    if (!activeUser || !progressReady) {
      window.toast?.("Hãy đợi tải xong tài khoản rồi thử lại.");
      return;
    }
    const name = cleanName(value);
    const unit = String(unitValue || "").trim().slice(0, 60);
    if (!name) { status("Nhập tên hiển thị để xuất hiện trên bảng xếp hạng."); return; }
    const version = accountVersion;
    try {
      const { error } = await saveLeaderboardRow(activeUser.id, { nickname: name, unit }, name);
      if (version !== accountVersion) return;
      if (error) throw error;
      accountName = name;
      accountUnit = unit;
      window.setAccountDisplayName?.(name, unit);
      updateLegacyNameForm();
      status("Đã lưu hồ sơ và cập nhật bảng xếp hạng.");
      window.toast?.("Đã lưu hồ sơ.");
      if ($("member-leaderboard")) refreshLeaderboard(true);
    } catch {
      if (version === accountVersion) {
        status("Chưa lưu được hồ sơ. Hãy thử lại.");
        window.toast?.("Chưa lưu được hồ sơ. Hãy thử lại.");
      }
    }
  }

  function setSignedIn(user) {
    const previousId = activeUser?.id || null;
    const userId = user?.id || null;
    const changed = previousId !== userId;
    activeUser = user || null;
    const loggedIn = Boolean(activeUser);
    if (changed) {
      ++accountVersion;
      clearTimeout(timer);
      loading = false;
      progressReady = false;
      syncPending = false;
      accountName = cleanName(user?.user_metadata?.leaderboard_name) || cleanName(pendingProfileName());
      accountUnit = "";
      window.switchMemberAccount?.(userId, accountName);
      leaderboardRefreshAt = 0;
      leaderboardLoading = false;
      if ($("member-existing-name")) $("member-existing-name").value = "";
      if ($("member-password")) $("member-password").value = "";
    }
    updateLegacyNameForm();
    if ($("member-fields")) $("member-fields").style.display = loggedIn ? "none" : "block";
    if ($("member-signin-buttons")) $("member-signin-buttons").style.display = loggedIn ? "none" : "flex";
    if ($("member-signed-in")) $("member-signed-in").style.display = loggedIn ? "block" : "none";
    if ($("member-summary")) $("member-summary").textContent = loggedIn
      ? "Mỗi tài khoản có chương trình và tiến độ riêng."
      : "Đăng nhập để đồng bộ điểm học và xem bảng xếp hạng.";
    if (loggedIn && changed) {
      status("Đã đăng nhập. Đang khôi phục tiến độ học riêng tư...");
      restoreProgress(userId, accountVersion);
    } else if (!loggedIn && changed && signupName()) {
      signupName().hidden = true;
      signupName().value = "";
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
      client.auth.onAuthStateChange((_event, session) => setTimeout(() => setSignedIn(session?.user || null), 0));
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
    const nameInput = signupName();
    if (action === "signup" && nameInput?.hidden) {
      nameInput.hidden = false;
      nameInput.focus();
      status("Chọn tên hiển thị. Tên này sẽ tự xuất hiện trên bảng xếp hạng sau khi đăng nhập.");
      return;
    }
    const name = cleanName(nameInput?.value);
    if (action === "signup" && !name) { status("Nhập tên hiển thị để tạo tài khoản."); return; }
    const email = ($("member-email")?.value || "").trim();
    const password = $("member-password")?.value || "";
    if (!email || !password) { status("Nhập email và mật khẩu để tiếp tục."); return; }
    if (password.length < 8) { status("Mật khẩu cần có ít nhất 8 ký tự."); return; }
    status("Đang kết nối...");
    let result;
    try {
      result = action === "signup"
        ? await client.auth.signUp({ email, password, options: { data: { leaderboard_name: name } } })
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
    if (!progressReady) return;
    timer = setTimeout(syncProfile, 800);
  }

  function privateLearningState() {
    const copy = { ...state() };
    delete copy.name;
    delete copy.unit;
    delete copy.avPhoto;
    return copy;
  }

  async function restoreProgress(userId, version) {
    loading = true;
    try {
      const { data, error } = await client.from("member_progress")
        .select("learning_state").eq("user_id", userId).maybeSingle();
      if (version !== accountVersion) return;
      if (error) throw error;
      if (!syncPending && data?.learning_state && typeof data.learning_state === "object") {
        const current = state();
        const profile = { name: current.name, unit: current.unit, avPhoto: current.avPhoto };
        const merged = { ...current, ...data.learning_state, ...profile };
        if (JSON.stringify(current) !== JSON.stringify(merged)) {
          window.restoreMemberState?.(merged);
        }
        status("Đã khôi phục tiến độ học.");
      } else status("Tiến độ sẽ được lưu riêng vào tài khoản này.");
      const previous = await client.from("member_scores").select("nickname,unit").eq("user_id", userId).maybeSingle();
      if (version !== accountVersion) return;
      if (previous.error) throw previous.error;
      if (previous.data) {
        accountName = cleanName(previous.data?.nickname);
        accountUnit = previous.data.unit || "";
      }
      window.setAccountDisplayName?.(accountName, accountUnit);
      progressReady = true;
      updateLegacyNameForm();
    } catch (error) {
      if (version !== accountVersion) return;
      status("Chưa tải được tiến độ. Hãy mở lại ứng dụng để thử lại.");
      console.warn("Learning progress restore failed", error?.message || error);
    } finally {
      if (version === accountVersion) {
        loading = false;
        queueSync();
      }
    }
  }

  async function syncProfile() {
    if (!activeUser || !client || loading || !progressReady) return;
    const version = accountVersion;
    const userId = activeUser.id;
    const profileName = accountName;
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
        ? saveLeaderboardRow(userId, scores, profileName)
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
      if (version !== accountVersion) return;
      if (error) throw error;
      const key = profileNameKey(userId);
      if (profileName && localStorage.getItem(key) === profileName) {
        localStorage.removeItem(key);
        if (activeUser?.id === userId) window.toast?.("Đã cập nhật tên trên bảng xếp hạng.");
      }
      if (progressResult.error) throw progressResult.error;
      if (activeUser?.id === userId && $("member-leaderboard")) await refreshLeaderboard(true);
    } catch (error) {
      if (profileName && version === accountVersion) {
        status("Chưa cập nhật được bảng xếp hạng. Mở lại ứng dụng để thử lại.");
      }
      console.warn("Score sync failed", error?.message || error);
    } finally {
      if (version === accountVersion) {
        loading = false;
        if (syncPending) queueSync();
      }
    }
  }

  async function saveLeaderboardRow(userId, fields, initialName) {
    // Update only mutable columns. An upsert also requests UPDATE on user_id.
    const update = () => client.from("member_scores").update(fields).eq("user_id", userId);
    const existing = await update().select("user_id");
    if (existing.error || existing.data?.length) return existing;

    const inserted = await client.from("member_scores").insert({ nickname: initialName, ...fields, user_id: userId });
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
    const version = accountVersion;
    leaderboardLoading = true;
    const context = typeof window.getBoardContext === "function" ? window.getBoardContext() : { course: "en", period: "xp" };
    const lao = context.course === "lo";
    const weekColumn = lao ? "lao_week_key" : "week_key";
    const scoreColumn = lao ? (context.period === "w" ? "lao_weekly_xp" : "lao_xp") : (context.period === "w" ? "weekly_xp" : "xp");
    try {
      let query = client.from("member_scores")
        .select("user_id,nickname,unit,avatar,xp,weekly_xp,week_key,lao_xp,lao_weekly_xp,lao_week_key,streak")
        .not("nickname", "is", null).neq("nickname", "")
        .order(scoreColumn, { ascending: false }).order("user_id").limit(20);
      if (context.period === "w") query = query.eq(weekColumn, week());
      const { data, error } = await query;
      if (error) throw error;
      if (version !== accountVersion || !$("member-leaderboard")) return;
      const current = window.getBoardContext?.();
      if (current && (current.period !== context.period || current.course !== context.course)) {
        setTimeout(() => refreshLeaderboard(true), 0);
        return;
      }
      leaderboardRefreshAt = Date.now();
      const rows = (data || []).map((row) => ({
        id: row.user_id, nick: row.nickname, unit: row.unit, av: row.avatar, xp: row.xp,
        wxp: row.weekly_xp, wk: row.week_key, laoXP: row.lao_xp,
        laoWxp: row.lao_weekly_xp, laoWk: row.lao_week_key, streak: row.streak
      }));
      if (typeof window.setLeaderboardRows === "function") window.setLeaderboardRows(rows, lao ? "lo" : "en");
      if (typeof window.lbd === "function") window.lbd();
    } catch (error) {
      if (version !== accountVersion) return;
      status("Chưa tải được bảng xếp hạng. Hãy kiểm tra bảng member_scores trong Supabase.");
      console.warn("Leaderboard query failed", error?.message || error);
    } finally { if (version === accountVersion) leaderboardLoading = false; }
  }

  function open() {
    if ($("member-dialog")) $("member-dialog").style.display = "flex";
  }
  function close() { if ($("member-dialog")) $("member-dialog").style.display = "none"; }

  async function requestLaoAudio(text, signal) {
    const { data } = client ? await client.auth.getSession() : {};
    const token = data?.session?.access_token;
    if (!token) throw new Error("Hãy đăng nhập để dùng giọng tiếng Lào online.");
    const response = await fetch("/api/lao-speech", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ text }),
      signal,
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(body?.error || "Giọng tiếng Lào online hiện chưa khả dụng.");
    }
    if (!response.headers.get("Content-Type")?.startsWith("audio/")) throw new Error("Giọng tiếng Lào online hiện chưa khả dụng.");
    return response.arrayBuffer();
  }

  window.MemberCloud = { open, close, auth, queueSync, saveAccountName, saveAccountProfile, requestLaoAudio, manager: () => status("Chức năng quản lý dành riêng cho chủ ứng dụng.") };
  window.refreshLeaderboard = refreshLeaderboard;
  window.addEventListener("DOMContentLoaded", start, { once: true });
  if (document.readyState !== "loading") start();
})();
