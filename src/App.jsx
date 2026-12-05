import "./App.css";
import { AppContext } from "./AppContext";
import { useContext, useEffect, useRef } from "react";
import {Route, useLocation} from "react-router-dom";
import {getConfig, useIonRouter, IonTabs, IonTabBar, IonTabButton, IonLabel, IonIcon, IonRouterOutlet } from "@ionic/react";
import { calendarOutline, schoolOutline, easelOutline } from "ionicons/icons";
import { useTranslation } from 'react-i18next';
import isTeacherHost from "./utils/TeacherHost";
import { useNotificationSubscription, useNotificationTap } from "./utils/Notifications";
import { validateTeacherKey } from "./utils/TeacherAccess";
import { getCurrentTurnus } from "./utils/ScheduleTime";
import { checkForAppUpdate } from "./utils/AppUpdate";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase";
import { parseScheduleJson } from "./utils/ParseScheduleJson";
import { refreshStudentListsIfChanged } from "./utils/StudentList";

// After this long in the background the app starts over on the current turnus and the home view
const BACKGROUND_RESET_MS = 5 * 60 * 1000; // 5 minutes, on phones and computers

import Teachers from "./pages/Teachers";
import Classes from "./pages/Classes";
import Classrooms from "./pages/Classrooms";
import PageNotFound from "./pages/PageNotFound";

export default function App() {
  const { 
    teacherId,
    classId,
    classroomId,
    savedTeacherId,
    savedClassId,
    savedClassroomId,
    setTurnus,
    resumeCount,
    setResumeCount
  } = useContext(AppContext);
  const router = useIonRouter();
  const { t } = useTranslation();
  const location = useLocation();
  const config = getConfig();
  config.set('animated', false);

  // Teacher view unlocked by PIN: drop back to student view if the saved key was revoked
  useEffect(() => {
    validateTeacherKey();
  }, []);

  // Teacher view: load all classes' student lists in the background and save them for offline use,
  // at start and again after a long time in the background (resumeCount). Offline the saved lists stay
  useEffect(() => {
    if (!isTeacherHost) return;
    getDoc(doc(db, "schedules", "classes"))
      .then((docSnap) => {
        const classes = docSnap.exists() ? parseScheduleJson(docSnap.data().new_data) : null;
        if (!Array.isArray(classes)) return;
        return refreshStudentListsIfChanged(classes.map((item) => item.class_list_link));
      })
      .catch((error) => console.log("App > Could not load student lists:", error));
  }, [resumeCount]);

  // Home view: teacher view opens the saved teacher (or all teachers), student view the saved class (or all classes)
  const resetToHomeRef = useRef();
  useEffect(() => {
    resetToHomeRef.current = () => {
      checkForAppUpdate();
      setResumeCount((count) => count + 1);
      setTurnus(getCurrentTurnus());
      const entity = isTeacherHost ? "teachers" : "classes";
      const savedId = isTeacherHost ? savedTeacherId : savedClassId;
      router.push(savedId ? `/${entity}?id=${encodeURIComponent(savedId)}` : `/${entity}`, "root");
    };
  });

  // Back after more than 5 minutes in the background: look for a new app version, reload page
  // data (resumeCount, e.g. the student list), and show the current turnus and the home view,
  // whichever turnus and page were open
  useEffect(() => {
    let hiddenAt = null;
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt !== null && Date.now() - hiddenAt > BACKGROUND_RESET_MS) {
        resetToHomeRef.current();
      }
      hiddenAt = null;
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  // Push notifications for saved teacher, class and classroom
  useNotificationSubscription("teacher", savedTeacherId);
  useNotificationSubscription("class", savedClassId);
  useNotificationSubscription("classroom", savedClassroomId);

  // Native app: open the changed schedule when a notification is tapped
  useNotificationTap(({ entity, id }) => {
    const savedIds = {
      teachers: savedTeacherId,
      classes: savedClassId,
      classrooms: savedClassroomId,
    };
    const targetId = id || savedIds[entity];
    router.push(targetId ? `/${entity}?id=${encodeURIComponent(targetId)}` : `/${entity}`, "forward");
  });

  const normalizedPath = location.pathname.replace(/\/$/, "");
  let isActiveTabTeacher;
  let isActiveTabClasses;
  let isActiveTabClassrooms = normalizedPath.startsWith('/classrooms');

  let showTabs;
  if (isTeacherHost) {
    isActiveTabTeacher = normalizedPath === '' || normalizedPath.startsWith('/teachers');
    isActiveTabClasses = normalizedPath.startsWith('/classes');
    showTabs = ["", "/teachers", "/classes", "/classrooms"].includes(normalizedPath);
  } else {
    isActiveTabTeacher = normalizedPath.startsWith('/teachers');
    isActiveTabClasses = normalizedPath === '' || normalizedPath.startsWith('/classes');
    showTabs = ["", "/classes", "/classrooms"].includes(normalizedPath);
  }
  
  console.log("App > isTeacherHost:", isTeacherHost);
  console.log("App > showTabs:", showTabs);

  const handleClassesTabClick = () => {
    let currentParamId = "";
    if (location.pathname.startsWith("/classes")) {
      const searchParams = new URLSearchParams(location.search);
      currentParamId = searchParams.get("id");
    }
  
    let targetUrl = "/classes";
    if (currentParamId === savedClassId) {
      targetUrl = "/classes";
    } else if (currentParamId === classId) {
      targetUrl = savedClassId ? `/classes?id=${savedClassId}` : "/classes";
    } else {
      targetUrl = classId ? `/classes?id=${classId}` : "/classes";
    }
  
    router.push(targetUrl, "forward");
  };

  const handleTeachersTabClick = () => {
    let currentParamId = "";
    if (location.pathname.startsWith("/teachers")) {
      const searchParams = new URLSearchParams(location.search);
      currentParamId = searchParams.get("id");
    }

    let targetUrl = "/teachers";
    if (currentParamId === savedTeacherId) {
      targetUrl = "/teachers";
    } else if (currentParamId === teacherId) {
      targetUrl = savedTeacherId ? `/teachers?id=${savedTeacherId}` : "/teachers";
    } else {
      targetUrl = teacherId ? `/teachers?id=${teacherId}` : "/teachers";
    }
  
    router.push(targetUrl, "forward");
  };

  const handleClassroomsTabClick = () => {
    let currentParamId = "";
    if (location.pathname.startsWith("/classrooms")) {
      const searchParams = new URLSearchParams(location.search);
      currentParamId = searchParams.get("id");
    }

    let targetUrl = "/classrooms";
    if (currentParamId === savedClassroomId) {
      targetUrl = "/classrooms";
    } else if (currentParamId === classroomId) {
      targetUrl = savedClassroomId ? `/classrooms?id=${savedClassroomId}` : "/classrooms";
    } else {
      targetUrl = classroomId ? `/classrooms?id=${classroomId}` : "/classrooms";
    }
  
    router.push(targetUrl, "forward");
  };

  return (
    <IonTabs>
      {isTeacherHost ? (
        <IonRouterOutlet>
          <Route exact path={["/", "/teachers"]} component={Teachers} />
          <Route exact path="/classes" component={Classes} />
          <Route exact path="/classrooms" component={Classrooms} />
          <Route component={PageNotFound} />
        </IonRouterOutlet>
      ) : (
        <IonRouterOutlet>
          <Route exact path={["/", "/classes"]} component={Classes} />
          <Route exact path="/classrooms" component={Classrooms} />
          <Route component={PageNotFound} />
        </IonRouterOutlet>
      )}
      <IonTabBar slot="bottom" style={{ display: showTabs ? "flex" : "none" }}>
        <IonTabButton 
          tab="classes" 
          selected={isActiveTabClasses}
          onClick={handleClassesTabClick} 
        >
          <IonIcon icon={schoolOutline} />
          <IonLabel>{t("tabs.classes")}</IonLabel>
        </IonTabButton>
        {isTeacherHost && (
          <IonTabButton 
            tab="teachers" 
            selected={isActiveTabTeacher}
            onClick={handleTeachersTabClick} 
          >
            <IonIcon icon={calendarOutline} />
            <IonLabel>{t("tabs.teachers")}</IonLabel>
          </IonTabButton>
        )}
        <IonTabButton
          tab="classrooms"
          selected={isActiveTabClassrooms}
          onClick={handleClassroomsTabClick}
        >
          <IonIcon icon={easelOutline} />
          <IonLabel>{t("tabs.classrooms")}</IonLabel>
        </IonTabButton>
      </IonTabBar>
    </IonTabs>
  );
}