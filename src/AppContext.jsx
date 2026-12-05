import { createContext, useState, useEffect } from "react";
import { getCurrentTurnus } from "./utils/ScheduleTime";

export const AppContext = createContext();

export function AppContextProvider({ children }) {
  const [currentTime, setCurrentTime] = useState(new Date());
  const [turnus, setTurnus] = useState(true);
  // Goes up each time the app returns after a long time in the background (App.jsx), so pages can reload their data
  const [resumeCount, setResumeCount] = useState(0);
  const [teachersData, setTeachersData] = useState([]);
  const [teacherId, setTeacherId] = useState(null);
  const [savedTeacherId, setSavedTeacherId] = useState(() => localStorage.getItem("teacherId"));
  const [teachersSearchInput, setTeachersSearchInput] = useState("");
  const [classesData, setClassesData] = useState([]);
  const [classId, setClassId] = useState(null);
  const [savedClassId, setSavedClassId] = useState(() => localStorage.getItem("classId"));
  const [classesSearchInput, setClassesSearchInput] = useState("");
  const [classroomsData, setClassroomsData] = useState([]);
  const [classroomId, setClassroomId] = useState(null);
  const [savedClassroomId, setSavedClassroomId] = useState(() => localStorage.getItem("classroomId"));
  const [classroomsSearchInput, setClassroomsSearchInput] = useState("");

  const [isDarkModeStored, setIsDarkModeStored] = useState(() => {
    const storedIsDarkMode = localStorage.getItem("isDarkMode");
    console.log("AppContext > useState() > storedIsDarkMode:", storedIsDarkMode);
    return storedIsDarkMode;
  });

  const [isDarkMode, setIsDarkMode] = useState(() => {
    return isDarkModeStored === null
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : isDarkModeStored === "true";
  });

  // Change dark mode when the user changes their preference in the OS settings
  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (e) => setIsDarkMode(e.matches);

    mediaQuery.addEventListener("change", handler);

    return () => mediaQuery.removeEventListener("change", handler);
  }, []);

  useEffect(() => {
    document.body.classList.toggle("dark", isDarkMode);
  }, [isDarkMode]);

  // Open the app on the turnus of the next school day (flips at Friday 20:00)
  useEffect(() => {
    setTurnus(getCurrentTurnus());
  }, []);

  // Only the time: a turnus picked by hand stays while the app is open
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 60 * 1000); // 1 minute in milliseconds
    return () => clearInterval(timer);
  }, []);

  // Timers are paused in the background, so show the current time as soon as the app is back.
  // The turnus and the view are reset in App.jsx, after more than 5 minutes in the background
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") setCurrentTime(new Date());
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  return (
    <AppContext.Provider value={{
      isDarkMode, setIsDarkMode,
      currentTime, setCurrentTime,
      turnus, setTurnus,
      resumeCount, setResumeCount,
      teachersData, setTeachersData,
      teacherId, setTeacherId,
      savedTeacherId, setSavedTeacherId,
      teachersSearchInput, setTeachersSearchInput,
      classesData, setClassesData,
      classId, setClassId,
      savedClassId, setSavedClassId,
      classesSearchInput, setClassesSearchInput,
      classroomsData, setClassroomsData,
      classroomId, setClassroomId,
      savedClassroomId, setSavedClassroomId,
      classroomsSearchInput, setClassroomsSearchInput
    }}>
      {children}
    </AppContext.Provider>
  );
}