import "./Classes.css";
import { AppContext } from "../AppContext";
import PageLayout from "../components/PageLayout";
import ZoomableArea from "../components/ZoomableArea";
import {
  useIonRouter,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCol,
  IonGrid,
  IonIcon,
  IonRow
} from '@ionic/react';
import { useLocation } from "react-router-dom";
import { onSnapshot, doc } from 'firebase/firestore';
import { useContext, useEffect, useMemo, useState } from 'react';
import Loading from '../components/Loading';
import React from 'react';
import { useSwipeable } from 'react-swipeable';
import useArrowKeyNavigation from '../utils/useArrowKeyNavigation';
import { getCurrentTurnus, getScheduleDay, isOutsideSchoolDay } from '../utils/ScheduleTime';
import { chevronBackOutline, chevronForwardOutline } from 'ionicons/icons';
import { db } from '../../firebase';
import { useTranslation } from 'react-i18next';
import isTeacherHost from "../utils/TeacherHost";
import { parseScheduleJson } from "../utils/ParseScheduleJson";
import { getCachedStudentList, refreshStudentListsIfChanged, STUDENT_LISTS_EVENT } from "../utils/StudentList";

export default function Classes() {
  const {
    currentTime,
    turnus,
    resumeCount,
    classesData,
    setClassesData,
    classId,
    setClassId,
    setSavedClassId,
    classesSearchInput,
    setClassesSearchInput
  } = useContext(AppContext);
  const [allCardIds, setAllCardIds] = useState([]);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isPannable, setIsPannable] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  // Teacher view: show the class's student list in place of the timetable (stays on when switching classes)
  const [showStudentList, setShowStudentList] = useState(false);
  // Lists of all classes are saved in localStorage (App.jsx loads them at start); this goes up
  // whenever a load has finished, so the shown list is read again
  const [listsVersion, setListsVersion] = useState(0);
  // Set once a load started here has finished: only then a missing list means it is unavailable
  const [listsLoaded, setListsLoaded] = useState(false);
  const router = useIonRouter();
  const studentListLink = classesData[classId]?.class_list_link;
  // listsVersion: read localStorage again after a load, not on every render
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cachedStudentList = useMemo(() => getCachedStudentList(studentListLink), [studentListLink, listsVersion]);

  useEffect(() => {
    const handleListsLoaded = () => setListsVersion((version) => version + 1);
    window.addEventListener(STUDENT_LISTS_EVENT, handleListsLoaded);
    return () => window.removeEventListener(STUDENT_LISTS_EVENT, handleListsLoaded);
  }, []);

  // Opening a class's list loads the lists of all classes (or joins a load already running),
  // again after a long time in the background (resumeCount). The saved list shows meanwhile
  useEffect(() => {
    if (!isTeacherHost || !showStudentList || !studentListLink) return;
    let cancelled = false;
    const links = Object.values(classesData).map((item) => item?.class_list_link);
    refreshStudentListsIfChanged(links).finally(() => !cancelled && setListsLoaded(true));
    return () => { cancelled = true; };
    // classesData changes with every timetable update; the class's own link is enough to start a load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showStudentList, studentListLink, resumeCount]);

  const location = useLocation();
  const queryParams = new URLSearchParams(location.search);
  const classIdParam = queryParams.get("id");
  const classIdFromStorage = localStorage.getItem("classId");
  const { t } = useTranslation();

  useEffect(() => {
    if (!location.pathname.includes("classes")) return;
    console.log("Classes > classId =", classId);
    console.log("Classes > classIdParam =", classIdParam);
    setClassId(classIdParam);
  }, [location.pathname, location.search]);

  useEffect(() => {
    setTimeout(() => {
      const element = document.querySelector('#classes-ioncontent');
      element?.scrollToTop(0);
    }, 0);
  }, [classId]);

  useEffect(() => {
    setIsTouchDevice('ontouchstart' in window || navigator.maxTouchPoints > 0);

    console.log("Classes > classIdFromStorage =", classIdFromStorage);
    if (classIdFromStorage) {
      setSavedClassId(classIdFromStorage);
      if(classIdParam === null) {
        router.push(`/classes?id=${classIdFromStorage}`, "none", "replace");
      }
    }

    const classesDocRef = doc(db, "schedules", "classes");
    const unsubscribeSchedulesClasses = onSnapshot(
      classesDocRef,
      { includeMetadataChanges: true },
      (docSnap) => {
        if (docSnap.exists()) {
          const isFromCache = docSnap.metadata.fromCache;
          setFromCache(isFromCache);

          const newData = parseScheduleJson(docSnap.data().new_data);
          const olData = parseScheduleJson(docSnap.data().old_data) ?? [];
          if (newData === null) {
            console.log("Classes > No usable new_data!");
            return;
          }
          const data = [];
          for (let i = 0; i < newData.length; i++) {
            data[newData[i].name] = {
              id: newData[i].name,
              name: newData[i].name.split('').join('.'),
              classroom: newData[i].classroom,
              classteacher: newData[i].classteacher,
              viceteacher: newData[i].viceteacher,
              class_list_link: newData[i].class_list_link,
              newScheduleBlue: newData[i]?.plavi,
              oldScheduleBlue: olData[i]?.plavi,
              newScheduleRed: newData[i]?.crveni,
              oldScheduleRed: olData[i]?.crveni
            };
          }
          //console.log("Classes > newData = ", newData);
          //console.log("Classes > olData = ", olData);
          //console.log("Classes > data = ", data);
          setClassesData(data);
          const orderedIds = newData.map(item => item.name);
          setAllCardIds(orderedIds);
        } else {
          console.log("Classes > No such document!");
        }
      }
    );

    return () => unsubscribeSchedulesClasses();
  }, []);

  const handleCardOnClick = (classId) => (event) => {
    setClassesSearchInput("");
    router.push(`/classes?id=${classId}`, "forward", "push");
  };

  const navigateToCard = (direction) => {
    const currentIndex = allCardIds.indexOf(classId.toString());
    let newIndex;

    if (direction === 'left') {
      newIndex = currentIndex > 0 ? currentIndex - 1 : allCardIds.length - 1;
    } else {
      newIndex = currentIndex < allCardIds.length - 1 ? currentIndex + 1 : 0;
    }

    router.push(`/classes?id=${allCardIds[newIndex]}`, "forward", "push");
  };

  const handlers = useSwipeable({
    onSwipedLeft: () => navigateToCard('right'),
    onSwipedRight: () => navigateToCard('left'),
    trackMouse: true,
    delta: 200, // Increase this value to require a longer swipe
    trackTouch: isTouchDevice && !isPannable
  });

  // Keyboard counterpart of the swipe handlers for non-touch devices
  useArrowKeyNavigation(
    !isTouchDevice && !!classId && location.pathname.includes("classes"),
    navigateToCard
  );

  const timeSlots = [
    '08:00-08:45', '08:50-09:35', '09:40-10:25', '10:40-11:25',
    '11:30-12:15', '12:20-13:05', '13:10-13:55', '14:00-14:45',
    '14:50-15:35', '15:40-16:25', '16:40-17:25', '17:30-18:15',
    '18:20-19:05', '19:10-19:55'
  ];

  const days = ["mon", "tue", "wed", "thu", "fri"];

  const periods = [
    '1.', '2.', '3.', '4.', '5.', '6.', '7./0.', '8./1.',
    '9./2.', '10./3.', '11./4.', '12./5.', '13./6.', '14./7.'
  ];

  function handleClassroomPartOnClick(classroomId) {
    router.push(`/classrooms?id=${classroomId}`, "forward", "push");
  }

  function handleTeacherPartOnClick(teacherName) {
    router.push(`/teachers?name=${teacherName}`, "forward", "push");
  }

  // razrednik / zamjenik in the header: link to the teacher on the teacher host
  const renderHeaderTeacherLink = (teacherName) => {
    const name = teacherName?.trim();
    if (!isTeacherHost || !name) return teacherName;
    return (
      <span
        className="header-teacher-link clickable"
        onClick={() => handleTeacherPartOnClick(name)}
      >
        {teacherName}
      </span>
    );
  };

  // Student list from the class's Google Sheet (row 12 down), drawn as a table as tall as the list
  // Shows the saved list; "loading" until a load has finished, then "unavailable" if still missing
  const renderStudentList = () => {
    if (!cachedStudentList) {
      return <p className="student-list-message">{t(listsLoaded ? "studentListUnavailable" : "loading")}</p>;
    }
    const { headerRows, rows } = cachedStudentList;
    return (
      <table className="student-list-table">
        <thead>
          {headerRows.map((row, i) => (
            <tr key={i}>
              {/* The third column's header is always a bold "ZG" */}
              {row.map((value, j) => <th key={j}>{j === 2 ? <strong>ZG</strong> : value}</th>)}
            </tr>
          ))}
        </thead>
        <tbody>
          {/* The row followed by two more rows (the last student, before the totals) has a red bottom border */}
          {rows.map((row, i) => (
            <tr key={i} className={i === rows.length - 3 ? "red-bottom" : undefined}>
              {row.map((value, j) => <td key={j}>{value}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  const renderScheduleTable = (classData) => {
    if (!classData) return null;
    const rows = 14;
    const columns = 5;

    const formatnewCellContent = (content) => {
      if(content === null || content === undefined || content === "")
        content = ":";

      let substitution = false;
      if (content.startsWith("[")) {
        substitution = true;
        content = content.replace(/\[|\]/g, "");
      }
      const [subjectAndClassrromm, teacher] = content.split(':').map(part => part.trim());
      const [subjectPart, classroomPart] = subjectAndClassrromm.split('-').map(part => part.trim());

      return (
        <div className={substitution ? "timeslot-substitution" : "timeslot-original"}>
          <div className="subject-classroom">
            <span className="subject-part">
              {subjectPart}
            </span>
            {classroomPart && ' - '}
            <span
              className="classroom-part clickable"
              onClick={() => handleClassroomPartOnClick(classroomPart)}
            >
              {classroomPart}
            </span>
          </div>
          {teacher &&
            (isTeacherHost ? (
              <div
                className="teacher clickable"
                onClick={() => handleTeacherPartOnClick(teacher)}
              >
                {teacher}
              </div>
            ) : (
              <div className="teacher">{teacher}</div>
            ))
          }
        </div>
      );
    };

    const formatTimeSlotContent = (content) => {
      const parts = content.split('-');
      return parts.map((part, index) => (
        <React.Fragment key={index}>
          {index > 0 && <br />}
          {part.trim()}
        </React.Fragment>
      ));
    };

    const getCurrentTimeSlotIndex = () => {
      const currentHour = currentTime.getHours();
      const currentMinute = currentTime.getMinutes();
      for (let i = 0; i < timeSlots.length; i++) {
        const [start, end] = timeSlots[i].split('-');
        const [startHour, startMinute] = start.split(':').map(Number);
        const [endHour, endMinute] = end.split(':').map(Number);
        if (currentHour < endHour || (currentHour === endHour && currentMinute <= endMinute))
          return i;
      }
      return -1;
    };

    const currentTimeSlotIndex = getCurrentTimeSlotIndex();
    // "current" marker: only while the displayed turnus is the one in effect.
    // Outside school hours (20:00 - 7:55, or on the weekend) it marks the header of the school day.
    const showCurrent = turnus == getCurrentTurnus(currentTime);
    const outsideSchoolDay = isOutsideSchoolDay(currentTime);
    const currentDay = getScheduleDay(currentTime);
    const studentListShown = isTeacherHost && showStudentList;

    return (
      <div className="schedule-table-container">
        <table className="schedule-table">
          <thead>
            <tr>
              <th colSpan={7}>
                <div className="table-header-container">
                  <div className="header-container-left">
                    <div className="arrow-left" onClick={() => navigateToCard('left')}>
                      <IonIcon size="" icon={chevronBackOutline} />
                    </div>
                    {isTeacherHost && (
                      <div
                        className="class-list-link"
                        onClick={() => setShowStudentList((prev) => !prev)}
                      >
                        {showStudentList ? t("timetable") : t("studentRoster")}
                      </div>
                    )}
                  </div>
                  <div className="class-name">{classData.name}</div>
                  <div className="header-container-right">
                    <div>
                      {t("classTeacher")}:&nbsp;{renderHeaderTeacherLink(classData.classteacher)}<br />
                      {t("deputyClassTeacher")}:&nbsp;{renderHeaderTeacherLink(classData.viceteacher)}
                    </div>
                    <div className="arrow-right" onClick={() => navigateToCard('right')}>
                      <IonIcon size="" icon={chevronForwardOutline} />
                    </div>
                  </div>
                </div>
              </th>
            </tr>
            {/* With the student list shown the timetable rows stay, collapsed: they keep the
                column widths, so the list is exactly as wide as this class's timetable */}
            <tr className={`theader-${turnus ? "blue" : "red"} ${studentListShown ? "collapsed" : ""}`}>
              <th className='timeslot' colSpan={2}>{turnus ? t("turnusBlue") : t("turnusRed")}</th>
              {days.map((day, j) => (
                <th key={day} className={`day ${(showCurrent && outsideSchoolDay && j + 1 == currentDay) ? "current" : ""}`}>
                  <span className="day-long">{t(`daysLong.${day}`)}</span>
                  <span className="day-short">{t(`days.${day}`)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {studentListShown && (
              <tr>
                <td colSpan={7} className="student-list">
                  {renderStudentList()}
                </td>
              </tr>
            )}
            {[...Array(rows)].map((_, i) => (
              <tr key={i} className={`${i == 6 ? `middle-${turnus ? "blue" : "red"}` : ""} ${studentListShown ? "collapsed" : ""}`}>
                <td>{formatTimeSlotContent(timeSlots[i])}</td>
                <td><b>{periods[i]}</b></td>
                {[...Array(columns)].map((_, j) => {
                  const index = i + j * (rows + 1);
                  const newCellContent = turnus ? classData.newScheduleBlue[index] : classData.newScheduleRed[index];
                  let oldnewCellContent;
                  if (classData.oldScheduleBlue !== undefined)
                    oldnewCellContent = turnus ? classData.oldScheduleBlue[index] : classData.oldScheduleRed[index];
                  else
                    oldnewCellContent = newCellContent;

                  let backgroundColor = "";

                  return (
                    <td
                      key={j}
                      className={`${(showCurrent && !outsideSchoolDay && i == currentTimeSlotIndex && j + 1 == currentDay) ? "current" : ""} ${newCellContent != oldnewCellContent ? "changed" : ""} ${backgroundColor}`}
                    >
                      {newCellContent
                        .split(";")
                        .map((part, idx) => (
                          <div key={idx}>{formatnewCellContent(part.trim())}</div>
                        ))}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  if (Object.keys(classesData).length == 0) {
    return (
      <Loading />
    );
  } else if(classId !== null && !allCardIds.includes(classId)) {
      return (
        <PageLayout name="class-not-found">
            <p>{t("classNotFound")}</p>
        </PageLayout>
      );
  }

  return (
    <PageLayout name={`classes${fromCache ? " from-cache" : ""}`} center={false}>
      {classId ? (
        <ZoomableArea onPannableChange={setIsPannable}>
          {isTouchDevice ? (
            <div className="swipe-container" {...handlers}>
              {renderScheduleTable(classesData[classId])}
            </div>
          ) : (
            renderScheduleTable(classesData[classId])
          )}
        </ZoomableArea>
      ) : (
        <IonGrid>
          <IonRow>
            {
              allCardIds
                .filter(id => {
                  const division = classesData[id];
                  if (!division) return false;
                  return (
                    id.toLowerCase().includes(classesSearchInput.toLowerCase()) ||
                    division.name.toLowerCase().includes(classesSearchInput.toLowerCase())
                  );
                })
                .map(id => {
                  const classDivision = classesData[id];
                  return (
                    <IonCol key={id} size="12" size-md="6">
                      <IonCard onClick={handleCardOnClick(id)}>
                        <IonCardHeader>
                          <IonCardTitle>{classDivision.name}</IonCardTitle>
                        </IonCardHeader>
                      </IonCard>
                    </IonCol>
                  );
                })
            }
          </IonRow>
        </IonGrid>
      )}
    </PageLayout>
  );
};