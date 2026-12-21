import React, {
  createContext,
  useState,
  useContext,
  useEffect,
} from "react";
import { useNavigate } from "react-router-dom";
import { isTokenExpired, clearAccessToken } from "../auth/authStore";
import { clearAuthSession } from "../auth/nurseStore";
import { ensureAccessToken } from "../api/apiClient";
import { stopAllAnnouncements } from "./alertVoice";

const isDevMode = false;
const AuthContext = createContext();

const readAuthFlag = () => localStorage.getItem("isAuthenticated") === "true";

export const AuthProvider = ({ children }) => {
  const [role, setRole] = useState(() => {
    if (!readAuthFlag()) return null;
    const storedUserRole = localStorage.getItem("role");
    return storedUserRole ? JSON.parse(storedUserRole) : null;
  });

  const [isAuthenticated, setIsAuthenticated] = useState(readAuthFlag);

  // 開機自檢是否完成。false 時代表「還在確認登入狀態(可能正在 refresh)」，
  // 消費端(例如 Login)應該先等一下再決定要不要導頁。
  const [authReady, setAuthReady] = useState(false);

  const navigate = useNavigate();
  const [isUserInteracted, setIsUserInteracted] = useState(false);

  // ✅ Check and Load Authentication Status
  // 開機自檢：localStorage 說已登入，但 access token 可能已經過期
  // （例如使用者把分頁放著過夜、或重新整理）。
  // 此時「不能」直接當成登出 —— refresh token(HttpOnly cookie) 可能還有效，
  // 要先打一次 /auth/refresh 換新的 access token，真的換不到才清 session。
  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      if (!readAuthFlag()) {
        if (!cancelled) {
          setIsAuthenticated(false);
          setAuthReady(true);
        }
        return;
      }

      if (!isTokenExpired()) {
        if (!cancelled) {
          setIsAuthenticated(true);
          setAuthReady(true);
        }
        return;
      }

      // 過期 → 嘗試續期（與 PrivateRoute / 401 攔截器共用同一個 refresh promise，
      // 所以就算同時觸發也只會打一支 /auth/refresh）
      const token = await ensureAccessToken();
      if (cancelled) return;

      if (token) {
        setIsAuthenticated(true);
      } else {
        localStorage.removeItem("isAuthenticated");
        localStorage.removeItem("role");
        clearAuthSession();
        setRole(null);
        setIsAuthenticated(false);
      }
      setAuthReady(true);
    };

    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  // ✅ Handle Login
  const login = (role) => {
    setRole(role);
    localStorage.setItem("role", JSON.stringify(role));
    setIsAuthenticated(true);
    localStorage.setItem("isAuthenticated", "true");
  };

  // ✅ Handle Logout
  const logout = () => {
    setRole(null);
    stopAllAnnouncements();
    localStorage.removeItem("role");
    setIsAuthenticated(false);
    localStorage.removeItem("isAuthenticated");
    // 同時清掉 access token，否則旗標沒了但 token 還在，狀態不一致
    clearAccessToken();
    // 登入來源與護理師排班資料也要清掉，否則下一個使用者會沿用上一位的排班區域
    clearAuthSession();
    navigate("/");
  };

  // ✅ Handle Authentication Change Across Tabs
  useEffect(() => {
    const handleStorageChange = (event) => {
      if (event.key === "isAuthenticated") {
        const authStatus = event.newValue === "true";
        setIsAuthenticated(authStatus);
        if (!authStatus) {
          stopAllAnnouncements();
          clearAuthSession();
          navigate("/");
        }
      }
    };
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, [navigate]);

  // ✅ Fake Click to Simulate User Interaction
  useEffect(() => {
    const fakeClick = () => {
      document.body.click(); // Simulate user click
      setIsUserInteracted(true);
      //console.log(
      //   "Fake Click Executed! Audio permission should now be granted.",
      // );
    };

    setTimeout(fakeClick, 500);
  }, []);

  // toggle light/dark mode
const [isDarkMode, setDarkMode] = useState(() => {
  // const root = document.documentElement;
  // return root.classList.contains("dark");
    return localStorage.getItem("theme") === "dark";
  });

  useEffect(() => {
    const root = document.documentElement;

    if (isDarkMode) {
      root.classList.add("dark");
      localStorage.setItem("theme", "dark");  
    } else {
      root.classList.remove("dark");
      localStorage.removeItem("theme");
    }
  }, [isDarkMode]);

  const toggleThemeMode = () => {
    setDarkMode(prev => !prev);
  };

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        authReady,
        login,
        logout,
        isDevMode,
        role,
        isUserInteracted,
        toggleThemeMode,
        isDarkMode,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
