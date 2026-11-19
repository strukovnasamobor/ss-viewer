import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import HttpBackend from "i18next-http-backend";

i18n
  .use(HttpBackend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    fallbackLng: "en",
    // Only hr.json and en.json exist (and are precached): map hr-HR, en-US, ... onto them,
    // otherwise offline the missing hr-HR.json is retried for seconds before anything renders
    supportedLngs: ["hr", "en"],
    nonExplicitSupportedLngs: true,
    load: "languageOnly",
    debug: false,
    detection: {
      order: ["localStorage", "navigator"],
      caches: ["localStorage"],
    },
    interpolation: {
      escapeValue: false,
    },
    backend: {
      // path where resources get loaded from, {{lng}} is replaced automatically
      loadPath: "/i18n/{{lng}}.json",
    },
  });

export default i18n;