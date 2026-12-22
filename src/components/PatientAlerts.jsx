import React, { useState, useEffect, useRef } from "react";
import "/src/CSS/btn.css";
import "/src/CSS/general.css";
import "/src/CSS/input.css";
import "/src/CSS/overlay.css";
import "/src/CSS/patient.css";
import "/src/CSS/patient-custom.css";
import { useSearchParams } from "react-router-dom";
import useSessionStorageState from "../JS/PatientAlertSessionStorage";
import { useTranslation } from "react-i18next";
import SimpleBackdrop from "./LoadingOverlay";
import { useFloorSection } from "../JS/FloorSectionContext";
import api from "../api/apiClient";
import { TimeScale } from "chart.js";
import DatePicker from "react-datepicker";
import { tr } from "date-fns/locale";

function PatientAlerts({ patientIDs, isBatch = false, isBatchUEXT, patientIpMap }) {
  const { t, i18n } = useTranslation();

  const [searchParams] = useSearchParams();

  const macaddress = searchParams.get("macaddress") || "";

  // 這頁該打哪台後端：All 模式用網址帶進來的 ?ip=；單一模式用目前選取的 server。
  // 重整時 selectedServer 一開始為 null（servers 非同步載入），所以 route 分頁的 fetch
  // 會等 targetIp 有值再抓、並在它出現後自動重抓，避免打到預設台而抓不到資料。
  const { selectedServer } = useFloorSection();
  const ipParam = searchParams.get("ip");
  const targetIp = ipParam ?? selectedServer?.ip ?? null;

  // 批次模式下每個病患可能來自不同後端：用上層傳進來的 patientid → 來源 IP 對照表，
  // 讓每個病患的抓取/更新都打回它自己的那台；查不到就退回 targetIp（單一模式/目前選取）。
  const ipForPatient = (pid) => (patientIpMap && patientIpMap[pid]) || targetIp;

  const [currentState, setCurrentState] = useState([]);

  const [loading, setLoading] = useState(false); //loading screen

  const [isUEXT, setIsUEXT] = useState(true);

  var timeSlotTemplate = [
    {
      id: 0,
      start: {
        hour: 0,
        minute: 0,
      },
      end: {
        hour: 0,
        minute: 15,
      },
    },
    // {
    //   id: 1,
    //   start_time: {
    //     hour: 0,
    //     minute: 0,
    //   },
    //   end_time: {
    //     hour: 0,
    //     minute: 0,
    //   },
    // },
    // {
    //   id: 2,
    //   start_time: {
    //     hour: 0,
    //     minute: 0,
    //   },
    //   end_time: {
    //     hour: 0,
    //     minute: 0,
    //   },
    // },
  ];

  const default24HourNotification = [
    { id: 0, start: { hour: 0, minute: 0 }, end: { hour: 24, minute: 0 } },
  ];

  const [timeSlot, setTimeSlot] = useState([]);

  {
    /* GET API Patient Information */
  }
  const [patient, setPatient] = useState([]);

  const fetchPatientProfile = async () => {
    try {
      // const response = await fetch(`/api/7284/db/Patient`, {
      //   method: "GET",
      //   headers: {
      //     "Content-Type": "application/json",
      //   },
      // });

      // const contentType = response.headers.get("Content-Type");
      // if (!response.ok || !contentType?.includes("application/json")) {
      //   throw new Error(`Expected JSON, got: ${contentType}`);
      // }

      // const data = await response.json();
      const response = await api.get(
        `/api/7284/db/Patient`,
        targetIp ? { targetIp } : undefined,
      );
      const data = response.data;
      const matchingPatient = data.find((item) => item.deviceid === macaddress);
      // console.log("patient detail is ", matchingPatient);
      if (!matchingPatient) return;
      setPatient(matchingPatient);
    } catch (error) {
      console.error("Error fetching device data:", error.message, error);
    }
  };

  const [device, setDevice] = useState(null);
  const fetchDeviceInfo = async (mac) => {
    try {
      const response = await api.get(
        `/api/7284/db/Device/${mac}`,
        targetIp ? { targetIp } : undefined,
      );
      const data = response.data;
      setDevice(data);
      setIsUEXT(data.devicetype == 1);
      // console.log("device detail is ", data);
    } catch (error) {
      console.error("Error fetching device data:", error.message, error);
    }
  };

  {
    /* NOTIFICATION TIME RANGE ARRAY */
  }
  const NotificationTimeRange = [
    { id: 0, label: "00 - 24" },
    { id: 1, label: t("PatientAlert.Custom") },
  ];

  const PositionStatus = [
    { id: 1, label: t("PatientAlert.PostureAlerts-title1") },
    { id: 2, label: t("PatientAlert.PostureAlerts-title2") },
    { id: 3, label: t("PatientAlert.PostureAlerts-title3") },
    { id: 4, label: t("PatientAlert.PostureAlerts-title4") },
    { id: 5, label: t("PatientAlert.PostureAlerts-title5") },
    { id: 6, label: t("PatientAlert.PostureAlerts-title6") },
    { id: 7, label: t("PatientAlert.PostureAlerts-title7") },
  ];
  {
    /* HANDLE CHECK BOX */
  }
  // Notification
  const [selectedNotification, setSelectedNotification] = useState(null); // Track selected checkbox

  const handleNotificationCheckBox = (notification) => {
    setSelectedNotification((prev) => {
      return prev === notification ? null : notification;
    });
    // if (notification === 0) {
    //   setTimeSlot([
    //     { id: 0, start: { hour: 0, minute: 0 }, end: { hour: 24, minute: 0 } },
    //   ]);
    // }
    // if (notification === 1 && timeSlot.length === 0)
    //   handleAddAlertTimeSlot(notification);
  };
  useEffect(() => {
    if (selectedNotification === 1 && timeSlot.length === 0)
      handleAddAlertTimeSlot();
  }, [selectedNotification]);

  // Alert Repeat Time
  const [isARTChecked, setARTIsChecked] = useState(false);
  const handleARTCheckBox = () => {
    setARTIsChecked((prev) => !prev);
  };
  const [debounceInput, setDebounceInput] = useState("60");
  const handleDebounceInputChange = (e) => {
    setDebounceInput(e.target.value);
  };
  // Exit Bed Rate
  const [isEBRChecked, setEBRIsChecked] = useState(false);
  const handleEBRCheckBox = () => {
    setEBRIsChecked((prev) => !prev);
  };
  // Position
  const [selectedNotifications2, setSelectedNotifications2] = useState([]); // Track selected checkboxes
  const [inputValues, setInputValues] = useState(
    PositionStatus.reduce((acc, option) => {
      acc[option.id] = "600"; // Default value
      return acc;
    }, {}),
  );

  const handleNotificationCheckBox2 = (notification) => {
    setSelectedNotifications2((prev) => {
      if (!Array.isArray(prev)) prev = []; // Ensure state is always an array
      return prev.includes(notification)
        ? prev.filter((item) => item !== notification) // Deselect if already selected
        : [...prev, notification]; // Add to selected if not already selected
    });
  };
  const handleInputChange = (id, value) => {
    setInputValues((prev) => ({
      ...prev,
      [id]: value,
    }));
  };
  // Respiraton and Heart Beat Rate
  const [isRnHBChecked1, setRnHBIsChecked1] = useState(false);
  const handleRnHBCheckBox1 = () => {
    setRnHBIsChecked1((prev) => !prev);
  };

  const [respHighInput, setRespHighInput] = useState("20");
  const handleRespHighInputChange = (e) => {
    setRespHighInput(e.target.value);
  };
  const [respLowInput, setRespLowInput] = useState("12");
  const handleRespLowInputChange = (e) => {
    setRespLowInput(e.target.value);
  };

  const [isRnHBChecked2, setRnHBIsChecked2] = useState(false);
  const handleRnHBCheckBox2 = () => {
    setRnHBIsChecked2((prev) => !prev);
  };

  const [hbHighInput, setHbHighInput] = useState("100");
  const handleHbHighInputChange = (e) => {
    setHbHighInput(e.target.value);
  };
  const [hbLowInput, setHbLowInput] = useState("60");
  const handleHbLowInputChange = (e) => {
    setHbLowInput(e.target.value);
  };

  const [isRnHBChecked3, setRnHBIsChecked3] = useState(false);
  const handleRnHBCheckBox3 = () => {
    setRnHBIsChecked3((prev) => !prev);
  };
  const [isRnHBChecked4, setRnHBIsChecked4] = useState(false);
  const handleRnHBCheckBox4 = () => {
    setRnHBIsChecked4((prev) => !prev);
  };

  {
    /* HANDLE TOGGLE BUTTON */
  }
  // Notification
  const [notificationToggleState, setNotificationToggleState] = useState(false);
  const handleNotificationToggle = () => {
    setNotificationToggleState((prev) => !prev);
    if (!notificationToggleState) {
      setTurnOverToggleState(true);
    } else {
      setTurnOverToggleState(false);
    }
    // setSelectedNotification(1);
  };
  // Alert Repeat Time
  const [alertRepeatToggleState, setAlertRepeatToggleState] = useState(false);
  const handleAlertRepeatToggle = () => {
    if (notificationToggleState) {
      setAlertRepeatToggleState((prev) => !prev);
      // setARTIsChecked(() => false);
    } else {
      alert("At least one time interval for alerts has to be selected.");
    }
  };
  // Exit Bed Rate
  const [exitBedRateToggleState, setExitBedRateToggleState] = useState(false);
  const handleExitBedRateToggle = () => {
    if (notificationToggleState) {
      setExitBedRateToggleState((prev) => !prev);
      setEBRIsChecked(() => false);
      setSensitivityDropDown(() => false);
      if (positionToggleState) {
        setPositionToggleState(false);
      }
    } else {
      alert("At least one time interval for alerts has to be selected.");
    }
  };
  // 夜間(22:00–06:00)累計離床次數，僅 UEXT。前端只負責存 on/off(jlog)，由 console app 讀取後執行
  const [nightBedExitToggleState, setNightBedExitToggleState] = useState(false);
  // 必須「通知時段」與「離床警報」都開啟才能打開
  const handleNightBedExitToggle = () => {
    if (!notificationToggleState) {
      alert("At least one time interval for alerts has to be selected.");
    } else if (!exitBedRateToggleState) {
      alert("Bed exit alert has to be turned on first.");
    } else {
      setNightBedExitToggleState((prev) => !prev);
    }
  };
  // Position
  const [positionToggleState, setPositionToggleState] = useState(false);
  const handlePositionToggle = () => {
    if (notificationToggleState) {
      setPositionToggleState((prev) => !prev);
      // setAlertRepeatToggleState((prev) => !prev);
      //setSelectedNotifications2((prev) => false);
      if (exitBedRateToggleState) {
        setExitBedRateToggleState(false);
      }
    } else {
      alert("At least one time interval for alerts has to be selected.");
    }
  };
  // Respiration and Heart Beat
  const [respHeartBeatToggleState, setRespHeartBeatToggleState] =
    useState(false);
  const handleRespHeartBeatToggle = () => {
    if (notificationToggleState) {
      setRespHeartBeatToggleState((prev) => !prev);
      setRnHBIsChecked1(() => false); // Resp. Max
      setRnHBIsChecked2(() => false); // Resp. Min
      setRnHBIsChecked3(() => false); // Heart beat Max
      setRnHBIsChecked4(() => false); // Heart beat Min
    } else {
      alert("At least one time interval for alerts has to be selected.");
    }
  };
  // Set notification toggle button as main switch for rest of toggle buttons
  useEffect(() => {
    if (!notificationToggleState) {
      setAlertRepeatToggleState(false);
      setExitBedRateToggleState(false);
      setPositionToggleState(false);
      setRespHeartBeatToggleState(false);
    }
  }, [notificationToggleState]);
  // 通知時段或離床警報任一關閉（含切換到姿勢警報、載入舊資料）→ 夜間離床次數一併關閉
  useEffect(() => {
    if (
      nightBedExitToggleState &&
      !(notificationToggleState && exitBedRateToggleState)
    ) {
      setNightBedExitToggleState(false);
    }
  }, [notificationToggleState, exitBedRateToggleState, nightBedExitToggleState]);
  {
    /* HANDLE DROP DOWN MENU */
  }
  const [isSensitivityDropDown, setSensitivityDropDown] = useState(false);
  const [placeholder, setPlaceholder] = useState("Medium"); // Input placeholder

  const handleSensitivityDropDown = () => {
    setSensitivityDropDown((prev) => !prev);
  };
  const handleSensitivitySelect = (sensitivity) => {
    setPlaceholder(sensitivity);
    handleSensitivityDropDown;
  };

  {
    /* HANDLE DROP DOWN MENU CLICK OUTSIDE */
  }
  const dropdownRef = useRef(null);
  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setSensitivityDropDown(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, []);

  const useDynamicDropdownHeight = (ref, isActive) => {
    useEffect(() => {
      if (ref.current) {
        if (isActive) {
          // Calculate the total height of items
          const items = ref.current.querySelectorAll(".item");
          const totalHeight = Array.from(items).reduce(
            (acc, item) => acc + item.offsetHeight,
            0,
          );

          // Set the height dynamically
          ref.current.style.height = `${totalHeight}px`;
        } else {
          // Reset height when inactive
          ref.current.style.height = "0px";
        }
      }
    }, [ref, isActive]);
  };

  const dropdownSensitivityStyleRef = useRef(null);

  useDynamicDropdownHeight(dropdownSensitivityStyleRef, isSensitivityDropDown);
  {
    /* CONVERT betwwen binary and int32 */
  }

  // xxxxxxxx xxxxxxx_b = Disable(0) / Enable(1) all alerts
  // xxxxxxxx xxxxxx_xb = Disable(0) / Enable(1) exit alerts
  // xxxxxxxx xxxxx_xxb = Disable(0) / Enable(1) all physiological alerts
  // xxxxxxxx xxxx_xxxb = Disable(0) / Enable(1) heart rate alert
  // xxxxxxxx xxx_xxxxb = Disable(0) / Enable(1) respiratory rate alert
  // xxxxxxxx xx_xxxxxb = Disable(0) / Enable(1) all posture alerts
  // xxxxxxx_ xxxxxxxxb = Disable(0) / Enable(1) posture alert 1
  // xxxxxx_x xxxxxxxxb = Disable(0) / Enable(1) posture alert 2
  // xxxxx_xx xxxxxxxxb = Disable(0) / Enable(1) posture alert 3
  // xxxx_xxx xxxxxxxxb = Disable(0) / Enable(1) posture alert 4
  // xxx_xxxx xxxxxxxxb = Disable(0) / Enable(1) posture alert 5
  // xx_xxxxx xxxxxxxxb = Disable(0) / Enable(1) posture alert 6
  // x_xxxxxx xxxxxxxxb = Disable(0) / Enable(1) posture alert 7

  const updateToggleStatesFromAlertController = (alertController) => {
    const binaryStr = (alertController >>> 0).toString(2).padStart(32, "0"); // Convert to 32-bit binary

    // //console.log("the alertcontroller ", binaryStr);
    setNotificationToggleState(binaryStr[31] === "1"); //all alerts
    setExitBedRateToggleState(binaryStr[30] === "1"); //exit alerts
    setRespHeartBeatToggleState(binaryStr[29] === "1"); //all physiological alerts
    setRnHBIsChecked1(binaryStr[28] === "1"); //heart rate alert
    setRnHBIsChecked2(binaryStr[27] === "1"); //respiratory rate alert
    setPositionToggleState(binaryStr[26] === "1"); //all posture alerts

    if (binaryStr[30] === "1") {
      switch (alertList.exitalert) {
        case 60:
          setPlaceholder("High");
          break;
        case 70:
          setPlaceholder("Medium");
          break;
        case 80:
          setPlaceholder("Low");
          break;
        default:
          setPlaceholder("Medium");
          break;
      }
    } else {
      setPlaceholder("Medium");
    }

    let positionSelected = [];
    let a = 1;
    [23, 22, 21, 20, 19, 18, 17].forEach((index) => {
      if (binaryStr[index] === "1") {
        positionSelected.push(a);
      }
      a++;
    });
    setSelectedNotifications2(positionSelected);
  };

  const generateAlertControllerFromToggleStates = () => {
    let positionSelected = [];
    if (selectedNotifications2) {
      positionSelected = selectedNotifications2;
    }
    let binaryStr = "";

    binaryStr =
      (positionSelected.includes(7) ? "1" : "0") +
      (positionSelected.includes(6) ? "1" : "0") +
      (positionSelected.includes(5) ? "1" : "0") +
      (positionSelected.includes(4) ? "1" : "0") +
      (positionSelected.includes(3) ? "1" : "0") +
      (positionSelected.includes(2) ? "1" : "0") +
      (positionSelected.includes(1) ? "1" : "0") +
      "00" +
      (positionToggleState ? "1" : "0") + // Bit 5
      (isRnHBChecked2 ? "1" : "0") + // Bit 4
      (isRnHBChecked1 ? "1" : "0") + // Bit 3
      (respHeartBeatToggleState ? "1" : "0") + // Bit 2
      (exitBedRateToggleState ? "1" : "0") + // Bit 1
      (notificationToggleState ? "1" : "0"); // Bit 0

    // Pad to 32 bits with leading zeros
    binaryStr = binaryStr.padStart(32, "0");

    return parseInt(binaryStr, 2); // Convert binary string back to int32
  };

  {
    /* 翻身機制 */
  }
  const [turnOverToggleState, setTurnOverToggleState] = useState(false);
  const handleTurnOverToggleState = () => {
    setTurnOverToggleState((prev) => !prev);
    if (turnOverToggleState) {
      setIsTurnOverHoldTimeChecked(false);
      setIsPressureRiskChecked(false);
      setNotificationToggleState(false);
    }
    if (!turnOverToggleState) {
      setNotificationToggleState(true);
    }
  };
  // turn over hold time checkbox
  const [isTurnOverHoldTimeChecked, setIsTurnOverHoldTimeChecked] =
    useState(false);
  const handleTurnOverHoldTimeCheckbox = () => {
    setIsTurnOverHoldTimeChecked((prev) => !prev);
  };
  // turn over hold time input
  const [turnOverHoldTimeInput, setTurnOverHoldTimeInput] = useState(120);
  const handleTurnOverHoldTimeInputChange = (e) => {
    setTurnOverHoldTimeInput(e.target.value);
  };
  // pressure risk checkbox
  const [isPressureRiskChecked, setIsPressureRiskChecked] = useState(false);
  const handlePressureRiskCheckbox = () => {
    setIsPressureRiskChecked((prev) => !prev);
  };
  // pressure input
  const [pressureInput, setPressureInput] = useState(30);
  const handlePressureInputChange = (e) => {
    setPressureInput(e.target.value);
  };
  // pressure hold time input
  const [pressureHoldTimeInput, setPressureHoldTimeInput] = useState(120);
  const handlePressureHoldTimeInputChange = (e) => {
    setPressureHoldTimeInput(e.target.value);
  };
  {
    /* GET API Patient Alert List */
  }
  const [alertList, setAlertList] = useState(null);

  const [isNewAlert, setNewAlert] = useState(false);

  const fetchAlertList = async (patientid) => {
    try {
      // const response = await fetch(`/api/7284/db/Alert/${patientid}`, {
      //   method: "GET",
      //   headers: {
      //     "Content-Type": "application/json",
      //   },
      // });

      // const contentType = response.headers.get("Content-Type");
      // if (!response.ok || !contentType?.includes("application/json")) {
      //   throw new Error(`Expected JSON, got: ${contentType}`);
      // }

      // const data = await response.json();
      const response = await api.get(
        `/api/7284/db/Alert/${patientid}`,
        targetIp ? { targetIp } : undefined,
      );
      const data = response.data;
      if (data.code === -1) {
        //console.log(data.message);
        setNewAlert(true);
        return;
      }
      //console.log("Fetched data:", data);
      console.log("json:", data.jlog);
      setAlertList(data); // Update state with filtered object
      // //console.log("Fetched data:", data);
      //console.log("json:", data.jlog.alert_triggers);
      // //console.log("typeof:", typeof data.jlog.alert_triggers);
      let alertTrigger = data.jlog.alert_triggers.intervals;
      if (alertTrigger.length > 0) {
        if (
          alertTrigger.length === 1 &&
          alertTrigger[0].start.hour === 0 &&
          alertTrigger[0].start.minute === 0 &&
          alertTrigger[0].end.hour === 24 &&
          alertTrigger[0].end.minute === 0
        ) {
          setSelectedNotification(0);
        } else {
          setSelectedNotification(1);
          // console.log("alertTrigger: ", alertTrigger);
          alertTrigger.forEach(a =>{
            a.start.hour = toLocal(a.start.hour);
            // console.log("start: ", a.start.hour);
            a.end.hour = toLocal(a.end.hour);
            // console.log("end: ", a.end.hour);
          })
          setTimeSlot(alertTrigger);
        }
      }
      const alertTurnOver = data.jlog.alert_turn_over;
      const alertPressureRisk = data.jlog.alert_pressure_risk;
      if (
        data.jlog.alert_triggers.status &&
        (alertTurnOver.enable_tat || alertPressureRisk.enable_pra)
      ) {
        setTurnOverToggleState(true);
        setIsTurnOverHoldTimeChecked(alertTurnOver.enable_tat);
        setIsPressureRiskChecked(alertPressureRisk.enable_pra);
        setTurnOverHoldTimeInput(alertTurnOver.turn_over_time);
        setPressureInput(alertPressureRisk.risk_mmhg);
        setPressureHoldTimeInput(alertPressureRisk.risk_time);
      } else {
        setTurnOverToggleState(false);
        setIsTurnOverHoldTimeChecked(false);
        setIsPressureRiskChecked(false);
      }
    } catch (error) {
      console.error("Error fetching device data:", error.message, error);
    }
  };

  useEffect(() => {
    // console.log("macaddress: ", macaddress);
    if (macaddress === "") return;
    if (!targetIp) return; // 還不知道要打哪台 → 等 targetIp 出現再抓
    fetchPatientProfile();
    // batch 模式下不要呼叫 fetchDeviceInfo，否則會用 device.devicetype 蓋掉 isBatchUEXT
    if (!isBatch) {
      fetchDeviceInfo(macaddress);
    }
  }, [macaddress, isBatch, targetIp]);

  useEffect(() => {
    // if(patient.length === 0) return;
    if (patient && patient.patientid) {
      fetchAlertList(patient.patientid);
    }
  }, [patient]);

  const [batchAlertList, setBatchAlertList] = useState([]);

  const fetchBatchAlertList = async (patientid) => {
    const ip = ipForPatient(patientid); // 這個病患所屬的後端
    try {
      const response = await api.get(
        `/api/7284/db/Alert/${patientid}`,
        ip ? { targetIp: ip } : undefined,
      );

      // const contentType = response.headers.get("Content-Type");
      // if (!response.ok || !contentType?.includes("application/json")) {
      //   throw new Error(`Expected JSON, got: ${contentType}`);
      // }

      const data = await response.data;
      //console.log("fetched batch data: ", data);
      setBatchAlertList((prev) => {
        if (data.code === -1) {
          return [
            ...prev,
            {
              patientid: patientid,
              isNewAlert: true,
              srcIp: ip, // 記錄來源後端，供存檔時打回同一台
            },
          ];
        } else {
          return [
            ...prev,
            {
              patientid: patientid,
              isNewAlert: false,
              alertList: data,
              srcIp: ip, // 記錄來源後端，供存檔時打回同一台
            },
          ];
        }
      });
    } catch (error) {
      console.error("Error fetching device data:", error.message, error);
    }
  };

  useEffect(() => {
    if (!Array.isArray(patientIDs)) return;

    // batch 模式時，無論 patientIDs 多少個，isUEXT 都要跟 isBatchUEXT 同步
    setIsUEXT(isBatchUEXT);

    if (patientIDs.length === 1) {
      if (isBatch) {
        fetchAlertList(patientIDs[0]);
        fetchBatchAlertList(patientIDs[0]);
        setPatient({ patientid: patientIDs[0] });
      }
    } else {
      patientIDs.forEach((id) => fetchBatchAlertList(id));
    }
    console.log("patientalert: ", isBatchUEXT);
  }, [patientIDs, isBatch, isBatchUEXT]);
  // useEffect(() => {
  //   //console.log("batchlist: ", batchAlertList);
  // }, [batchAlertList]);

  useEffect(() => {
    if (alertList) {
      // Alert Controller
      updateToggleStatesFromAlertController(alertList.alertcontroller);
      // Alert Repeat Time
      if (alertList.debounce !== 0) {
        setAlertRepeatToggleState(true);
        setDebounceInput(alertList.debounce);
      } else {
        setAlertRepeatToggleState(false);
      }
      // 舊資料沒有這個欄位 → 視為 off
      setNightBedExitToggleState(
        alertList.jlog?.alert_night_exit?.enable_nec === true,
      );
      // Exit Bed Alert Sensitivity

      // Position Alert
      const postureAlerts = {
        1: alertList.posturealert1,
        2: alertList.posturealert2,
        3: alertList.posturealert3,
        4: alertList.posturealert4,
        5: alertList.posturealert5,
        6: alertList.posturealert6,
        7: alertList.posturealert7,
      };
      setInputValues(postureAlerts);
      // Physiological Alert
      setRespHighInput(alertList.respiratoryratehighlimit);
      setRespLowInput(alertList.respiratoryratelowlimit);
      setHbHighInput(alertList.heartratehighlimit);
      setHbLowInput(alertList.heartratelowlimit);
    }
  }, [alertList]);

  // const formatAlertStartTimeToUTC = () => {
  //   var StartTime_Local =
  //     startTime === endTime
  //       ? 0
  //       : selectedNotification === 5
  //         ? parseInt(customStartTime, 10)
  //         : startTime;
  //   var StartTime_UTC = StartTime_Local - 8;
  //   return StartTime_UTC < 0 ? StartTime_UTC + 24 : StartTime_UTC;
  // };

  // const formatAlertEndTimeToUTC = () => {
  //   var EndTime_Local =
  //     startTime === endTime
  //       ? 24
  //       : (selectedNotification === 5
  //           ? parseInt(customEndTime, 10)
  //           : endTime) || 24;
  //   var EndTime_UTC = EndTime_Local - 8;
  //   return EndTime_UTC < 0 ? EndTime_UTC + 24 : EndTime_UTC;
  // };

  {
    /* Requestbody */
  }
  const requestBody_PUT = {
    alertcontroller: generateAlertControllerFromToggleStates(),
    // alertstarttime: startTime,
    // alertstoptime: endTime,
    debounce: alertRepeatToggleState ? parseInt(debounceInput, 10) : 0,
    exitalert: placeholder === "High" ? 60 : placeholder === "Medium" ? 70 : 80,
    posturealert1: parseInt(inputValues[1], 10),
    posturealert2: parseInt(inputValues[2], 10),
    posturealert3: parseInt(inputValues[3], 10),
    posturealert4: parseInt(inputValues[4], 10),
    posturealert5: parseInt(inputValues[5], 10),
    posturealert6: parseInt(inputValues[6], 10),
    posturealert7: parseInt(inputValues[7], 10),
    heartratehighlimit: parseInt(hbHighInput, 10),
    heartratelowlimit: parseInt(hbLowInput, 10),
    respiratoryratehighlimit: parseInt(respHighInput, 10),
    respiratoryratelowlimit: parseInt(respLowInput, 10),
    jlog: {
      alert_triggers: {
        status: notificationToggleState,
        intervals:
          selectedNotification === 0
            ? default24HourNotification
            : sortTimeSlotByLabel(timeSlot),
      },
      alert_turn_over: {
        enable_tat: isTurnOverHoldTimeChecked,
        turn_over_time: parseInt(turnOverHoldTimeInput, 10),
      },
      alert_pressure_risk: {
        enable_pra: isPressureRiskChecked,
        risk_mmhg: parseInt(pressureInput, 10),
        risk_time: parseInt(pressureHoldTimeInput, 10),
      },
      alert_night_exit: {
        enable_nec: isUEXT && nightBedExitToggleState,
      },
    },
  };

  const requestBody_POST = {
    alertcontroller: generateAlertControllerFromToggleStates() || 3,
    alertstarttime: 0,
    alertstoptime: 0,
    debounce: (alertRepeatToggleState ? parseInt(debounceInput, 10) : 0) || 0,
    exitalert:
      (placeholder === "High" ? 60 : placeholder === "Medium" ? 70 : 80) || 70,
    posturealert1: parseInt(inputValues[1], 10) || 600,
    posturealert2: parseInt(inputValues[2], 10) || 600,
    posturealert3: parseInt(inputValues[3], 10) || 600,
    posturealert4: parseInt(inputValues[4], 10) || 600,
    posturealert5: parseInt(inputValues[5], 10) || 600,
    posturealert6: parseInt(inputValues[6], 10) || 600,
    posturealert7: parseInt(inputValues[7], 10) || 600,
    heartratehighlimit: parseInt(hbHighInput, 10) || 100,
    heartratelowlimit: parseInt(hbLowInput, 10) || 60,
    respiratoryratehighlimit: parseInt(respHighInput, 10) || 20,
    respiratoryratelowlimit: parseInt(respLowInput, 10) || 12,
    enablealert1: true,
    enablealert2: true,
    enablealert3: true,
    enablealert4: true,
    enablealert5: true,
    enablealert6: true,
    enablealert7: true,
    patientid: patient.patientid,
    jlog: {
      alert_triggers: {
        status: true,
        intervals:
          selectedNotification === 0
            ? default24HourNotification
            : sortTimeSlotByLabel(timeSlot),
      },
      alert_turn_over: {
        enable_tat: isTurnOverHoldTimeChecked,
        turn_over_time: parseInt(turnOverHoldTimeInput, 10),
      },
      alert_pressure_risk: {
        enable_pra: isPressureRiskChecked,
        risk_mmhg: parseInt(pressureInput, 10),
        risk_time: parseInt(pressureHoldTimeInput, 10),
      },
      alert_night_exit: {
        enable_nec: isUEXT && nightBedExitToggleState,
      },
    },
  };

  const handleUpdateAlertClicked = () => {
    if (selectedNotification !== 0 && timeSlot.length === 0) {
      alert("At least one time interval need to be set!");
      return;
    }

    if (isBatch) {
      if (
        isNewAlert &&
        !notificationToggleState &&
        !alertRepeatToggleState &&
        !exitBedRateToggleState &&
        !positionToggleState &&
        !respHeartBeatToggleState
      ) {
        alert("At least change one status of alert settings !");
        return;
      }
      // //console.log("AAAAA");
      batchAlertList.forEach((alert) => {
        if (alert.isNewAlert) {
          requestBody_POST.patientid = alert.patientid;
          POST_PatientAlert(alert.srcIp); // 打回該病患所屬的後端
        } else {
          PUT_PatientAlert(alert.alertList, alert.patientid, alert.srcIp);
        }
      });
    } else {
      // handle new patient but no change of toggle state
      if (
        isNewAlert &&
        !notificationToggleState &&
        !alertRepeatToggleState &&
        !exitBedRateToggleState &&
        !positionToggleState &&
        !respHeartBeatToggleState
      ) {
        alert("At least change one status of alert settings !");
        return;
      }
      if (isNewAlert) {
        console.log("the input requestbody is ", requestBody_POST);
        POST_PatientAlert();
      } else {
        console.log("the input requestbody is ", requestBody_PUT);
        PUT_PatientAlert(alertList, patient.patientid);
      }
    }
  };
  const handleTurnOffAllAlertClicked = () => {
    if (isBatch) {
      batchAlertList.forEach((alert) => {
        if (alert.isNewAlert) {
          return;
        } else {
          deletePatientAlert_API(alert.patientid, alert.srcIp); // 打回該病患所屬的後端
        }
      });
    } else {
      if (isNewAlert) {
        return;
      } else {
        deletePatientAlert_API(patient.patientid);
      }
    }
    window.location.reload();
  };
  const deletePatientAlert_API = async (patientId, overrideIp) => {
    const ip = overrideIp ?? targetIp;
    try {
      const response = await api.delete(
        `/api/7284/db/Alert/${patientId}`,
        ip ? { targetIp: ip } : undefined,
      );
    } catch (error) {
      console.error("Error fetching device data:", error.message, error);
    }
  };
  {
    /* POST API Update Toggle State */
  }
  const POST_PatientAlert = async (overrideIp) => {
    const ip = overrideIp ?? targetIp;
    try {
      setLoading(true);
      //console.log("requestBody_POST: ", requestBody_POST.jlog.alert_triggers.intervals);

      // const response = await fetch(`/api/7284/db/Alert`, {
      //   method: "POST",
      //   headers: {
      //     "Content-Type": "application/json",
      //   },
      //   body: JSON.stringify(requestBody_POST), // Convert the requestBody to JSON
      // });

      // if (!response.ok) {
      //   throw new Error(`HTTP error! status: ${response.status}`);
      // }
      // const data = await response.json();

      //TODO
      const response = await api.post(
        `/api/7284/db/Alert`,
        requestBody_POST,
        ip ? { targetIp: ip } : undefined,
      );
      const data = response.data;
      if (data.code !== 0) {
        //console.log(data.message);
        alert(data.message);
        return;
      }
      //console.log("Device POST successfully:", data);
      // alert("Update Successfully!");
      window.location.reload();

      // //console.log(data); // Return the response data if needed
    } catch (error) {
      console.error("Error updating device:", error.message);
    } finally {
      setLoading(false);
    }
  };

  {
    /* PUT API Update Toggle State */
  }
  const PUT_PatientAlert = async (alertList, patientid, overrideIp) => {
    const ip = overrideIp ?? targetIp;
    try {
      // Remove 'alertguid' from the alertList
      const { alertguid, ...filteredAlertList } = alertList; // Destructure to exclude alertguid

      // Combine the filtered alert list with the new request body
      const updatedData = { ...filteredAlertList, ...requestBody_PUT };
      //console.log("updatedData: ", updatedData.jlog.alert_triggers.intervals);
      // return;
      setLoading(true);

      // const response = await fetch(`/api/7284/db/Alert/${patientid}`, {
      //   method: "PUT",
      //   headers: {
      //     "Content-Type": "application/json",
      //   },
      //   body: JSON.stringify(updatedData), // Convert the requestBody to JSON
      // });

      // if (!response.ok) {
      //   throw new Error(`HTTP error! status: ${response.status}`);
      // }
      // const data = await response.json();

      // TODO
      const response = await api.put(
        `/api/7284/db/Alert/${patientid}`,
        updatedData,
        ip ? { targetIp: ip } : undefined,
      );
      const data = response.data;
      if (data.code !== 0) {
        //console.log(data.message);
        alert(data.message);
        return;
      }
      //console.log("Device PUT successfully:", data);
      // alert("Update Successfully!");
      //console.log(data); // Return the response data if needed
      window.location.reload();
    } catch (error) {
      console.error("Error updating device:", error.message);
    } finally {
      setLoading(false);
    }
  };
  {
    /* PUT API RESET TO DEFAULT */
  }
  const requestBody_PUT_RESET = {
    alertcontroller: 3,
    alertstarttime: 0,
    alertstoptime: 24,
    debounce: 60,
    exitalert: 70,
    posturealert1: 600,
    posturealert2: 600,
    posturealert3: 600,
    posturealert4: 600,
    posturealert5: 600,
    posturealert6: 600,
    posturealert7: 600,
    heartratehighlimit: 100,
    heartratelowlimit: 60,
    respiratoryratehighlimit: 20,
    respiratoryratelowlimit: 12,
    jlog: {
      alert_triggers: { status: true, intervals: default24HourNotification },
      alert_turn_over: {
        enable_tat: false,
        turn_over_time: 120,
      },
      alert_pressure_risk: {
        enable_pra: false,
        risk_mmhg: 30,
        risk_time: 120,
      },
      alert_night_exit: {
        enable_nec: false,
      },
    },
  };
  const PUT_PatientAlert_RESET = async (alertList, patientid) => {
    try {
      // Remove 'alertguid' from the alertList
      const { alertguid, ...filteredAlertList } = alertList; // Destructure to exclude alertguid

      // Combine the filtered alert list with the new request body
      const updatedData = { ...filteredAlertList, ...requestBody_PUT_RESET };

      setLoading(true);

      // const response = await fetch(`/api/7284/db/Alert/${patientid}`, {
      //   method: "PUT",
      //   headers: {
      //     "Content-Type": "application/json",
      //   },
      //   body: JSON.stringify(updatedData), // Convert the requestBody to JSON
      // });

      // if (!response.ok) {
      //   throw new Error(`HTTP error! status: ${response.status}`);
      // }
      // const data = await response.json();
      const response = await api.put(
        `/api/7284/db/Alert/${patientid}`,
        updatedData,
        targetIp ? { targetIp } : undefined,
      );

      const data = response.data;
      if (data.code !== 0) {
        //console.log(data.message);
        alert(data.message);
        return;
      }
      //console.log("Device RESET successfully:", data);
      // alert("Update Successfully!");
      //console.log(data); // Return the response data if needed
      window.location.reload();
    } catch (error) {
      console.error("Error updating device:", error.message);
    } finally {
      setLoading(false);
    }
  };
  const handleResetAlertClicked = () => {
    if (!isNewAlert) {
      PUT_PatientAlert_RESET(alertList, patient.patientid);
    }
  };

  const handleAddAlertTimeSlot = () => {
    // //console.log("selectedNotification: ", selectedNotification);
    if (selectedNotification !== 1) return;
    if (timeSlot.length >= 5) {
      window.alert("Alert trigger time is limited up to 5 intervals only.");
      return;
    }
    const newStartDate = new Date();
    const minutes = newStartDate.getMinutes();
    const roundedMinutes = Math.round(minutes / 5) * 5;
    newStartDate.setMinutes(roundedMinutes, 0, 0);

    const newEndDate = new Date(newStartDate.getTime() + 60 * 60 * 1000);
    setTimeSlot((prev) => [
      ...prev,
      {
        id: timeSlot.length === 0 ? 0 : timeSlot[timeSlot.length - 1].id + 1, // unique key
        start: {
          hour: newStartDate.getHours(),
          minute: newStartDate.getMinutes(),
        },
        end: {
          hour: newEndDate.getHours(),
          minute: newEndDate.getMinutes(),
        },
      },
    ]);
  };
  const handleRemoveAlertTimeSlot = (id) => {
    //console.log("delete time slot id: ", id);
    if (timeSlot.length === 1) return;
    setTimeSlot((prev) => prev.filter((slot) => slot.id !== id));
  };

  const updateSlotTime = (id, type, newHour, newMinute) => {
    setTimeSlot((prevSlots) =>
      prevSlots.map((slot) =>
        slot.id === id
          ? {
              ...slot,
              [type]: { hour: newHour, minute: newMinute },
            }
          : slot,
      ),
    );
  };

  // useEffect(() => {
  //   //console.log("time slot: ", timeSlot);
  // }, [timeSlot]);

  function sortTimeSlotByLabel(timeSlot) {
    // const temp = [];
    // //console.log("debug: ", timeSlot);
    // timeSlot = timeSlot.filter((slot) => slot.start !== "" || slot.end !== "");
    return sortIntervals(
      timeSlot.filter((slot) => slot.start !== "" || slot.end !== ""),
    );
    // timeSlot.sort((a, b) => a.id - b.id);
    // timeSlot.map((slot, index) => {
    //   temp.push({
    //     id: index,
    //     start: {
    //       hour: parseInt(slot.start.hour, 10),
    //       minute: parseInt(slot.start.minute, 10),
    //     },
    //     end: {
    //       hour: parseInt(slot.end.hour, 10),
    //       minute: parseInt(slot.end.minute, 10),
    //     },
    //   });
    // });
    // return temp;
  }
  
  const toLocal = (t) => (t + 8) % 24;
  
  function sortIntervals(intervals) {
    const toUTC = (t) => (t - 8 + 24) % 24;
    const toMinutes = (t) => t.hour * 60 + t.minute;
    const toTime = (m) => ({
      hour: toUTC(Math.floor(m / 60)),
      minute: m % 60,
    });

    let normalized = [];

    // Step 1: convert to minutes and split cross-midnight
    intervals.forEach((i) => {
      let start = toMinutes(i.start);
      let end = toMinutes(i.end);

      // 結束時間 00:00 代表「到當天午夜」(24:00)，
      // 例如後端存 UTC 12:00–16:00，讀回來顯示成 20:00–00:00，不應再被切成跨日
      if (end === 0 && start > 0) end = 1440;
      if (end === start) return; // 零長度區間直接略過

      if (end < start) {
        // cross midnight
        normalized.push({ start, end: 1440 });
        normalized.push({ start: 0, end });
      } else {
        normalized.push({ start, end });
      }
    });

    // Step 2: sort
    normalized.sort((a, b) => a.start - b.start);

    // Step 3: merge overlaps
    let merged = [];

    for (let interval of normalized) {
      if (!merged.length || merged[merged.length - 1].end < interval.start) {
        merged.push({ ...interval });
      } else {
        merged[merged.length - 1].end = Math.max(
          merged[merged.length - 1].end,
          interval.end,
        );
      }
    }

    // Step 4: check full coverage
    if (
      merged.length === 1 &&
      merged[0].start === 0 &&
      merged[0].end === 1440
    ) {
      return default24HourNotification;
    }

    // Step 5: convert back and assign id
    return merged.map((m, index) => ({
      id: index,
      start: toTime(m.start),
      end: toTime(m.end),
    }));
  }

  return (
    <div className="alertSection">
      <SimpleBackdrop open={loading} />
      {/* Notification */}
      <div className="alertSetting">
        <div className="alertHead">
          <h1>{t("PatientAlert.Notification")}</h1>
          <div
            className={`toggle ${notificationToggleState ? "active" : ""}`}
            onClick={handleNotificationToggle}
          >
            <img
              className="line"
              src="/src/assets/toggle-line.svg"
              alt="toggle button"
            />
            <img className="dot" src="/src/assets/toggle-dot.svg" alt="" />
          </div>
        </div>
        <div
          className="alertOpt"
          style={{ display: notificationToggleState ? "" : "none" }}
        >
          <p className="alertDesc">
            {t("PatientAlert.NotificationDescription")}
          </p>
          <div className="opt-list">
            <div
              className={`opt-grid ${notificationToggleState ? "active" : ""}`}
            >
              {NotificationTimeRange.map((option) => (
                <div key={option.id} className="opt-box">
                  <div
                    className={`opt ${
                      option.id === 1 ? "custom" : "duration"
                    } ${notificationToggleState ? "on" : ""} ${
                      selectedNotification === option.id ? "active" : ""
                    }`}
                  >
                    <img
                      src="/src/assets/checkbox-blank-outline.svg"
                      alt=""
                      onClick={() => handleNotificationCheckBox(option.id)}
                    />
                    <div className="desc-box">
                      <p>{option.label}</p>
                      {option.id === 1 && (
                        <div className="desc-list">
                          {selectedNotification === 1 &&
                            timeSlot.map((slot) => {
                              // //console.log("slot: ",slot);
                              return (
                                <div className="desc" key={slot.id}>
                                  <div className="desc-input">
                                    <TimePicker
                                      hour={slot.start.hour}
                                      minute={slot.start.minute}
                                      onChange={(h, m) =>
                                        updateSlotTime(slot.id, "start", h, m)
                                      }
                                    />
                                  </div>
                                  <p>{t("PatientAlert.To")}</p>
                                  <div className="desc-input">
                                    <TimePicker
                                      hour={slot.end.hour}
                                      minute={slot.end.minute}
                                      onChange={(h, m) =>
                                        updateSlotTime(slot.id, "end", h, m)
                                      }
                                    />
                                  </div>
                                  <div
                                    className="close-button"
                                    onClick={() =>
                                      handleRemoveAlertTimeSlot(slot.id)
                                    }
                                  >
                                    <img
                                      src="/src/assets/close.svg"
                                      alt="close icon"
                                      className="close"
                                    />
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="assistive-text">This is a line of text</div>
                </div>
              ))}
            </div>
            <div className="btn-gp">
              <div
                className="btn"
                id="addTimeSlot"
                onClick={() => handleAddAlertTimeSlot()}
              >
                <img src="" alt="" className="prefix" />
                <p className="btn-text">{t("PatientAlert.AddNewAlert")}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="alertSetting" style={{ display: "none" }}>
        <div className="alertHead">
          <h1>{t("PatientAlert.RepeatedAlert")}</h1>
          <div
            className={`toggle ${alertRepeatToggleState ? "active" : ""}`}
            onClick={handleAlertRepeatToggle}
          >
            <img
              className="line"
              src="/src/assets/toggle-line.svg"
              alt="toggle button"
            />
            <img className="dot" src="/src/assets/toggle-dot.svg" alt="" />
          </div>
        </div>
        <div
          className="alertOpt"
          style={{ display: alertRepeatToggleState ? "" : "none" }}
        >
          <p className="alertDesc">
            {t("PatientAlert.RepeatedAlertDescription")}
          </p>
          <div className="opt-list">
            <div
              className={`opt-grid ${alertRepeatToggleState ? "active" : ""}`}
            >
              <div className="opt-box">
                <div
                  className={`opt ${alertRepeatToggleState ? "on" : ""} ${
                    alertRepeatToggleState ? "active" : ""
                  } `}
                >
                  <img src="/src/assets/checkbox-blank-outline.svg" alt="" />
                  <div className="desc-box">
                    <p>{t("PatientAlert.Limitrepeatedalerts")}</p>
                    <div className="desc">
                      <p>{t("PatientAlert.Limitrepeatedalerts-description")}</p>
                      <div className="desc-input">
                        <input
                          type="number"
                          value={alertRepeatToggleState ? debounceInput : ""}
                          onChange={handleDebounceInputChange}
                          readOnly={!alertRepeatToggleState}
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <div className="assistive-text">This is a line of text</div>
              </div>
            </div>
            {/* <div className="btn-gp">
              <div
                className={`btn text-only ${
                  alertRepeatToggleState ? "" : "inactive"
                }`}
              >
                <img src="" alt="" className="prefix" />
                <p className="btn-text">Save</p>
              </div>
            </div> */}
          </div>
        </div>
      </div>
      <div className="alertSetting" style={{ display: isUEXT ? "" : "none" }}>
        <div className="alertHead">
          <h1>{t("PatientAlert.BedExitAlert")}</h1>
          <div
            className={`toggle ${exitBedRateToggleState ? "active" : ""}`}
            onClick={handleExitBedRateToggle}
          >
            <img
              className="line"
              src="/src/assets/toggle-line.svg"
              alt="toggle button"
            />
            <img className="dot" src="/src/assets/toggle-dot.svg" alt="" />
          </div>
        </div>
        <div
          className="alertOpt"
          style={{ display: exitBedRateToggleState ? "" : "none" }}
        >
          <p className="alertDesc">
            {t("PatientAlert.BedExitAlertDescription")}
          </p>
          <div className="opt-list">
            <div
              className={`opt-grid ${exitBedRateToggleState ? "active" : ""}`}
            >
              <div className="opt-box">
                <div
                  className={`opt active ${exitBedRateToggleState ? "on" : ""} `}
                >
                  <img
                    src={`${
                      exitBedRateToggleState
                        ? "/src/assets/checkbox-filled-outline.svg"
                        : "/src/assets/checkbox-blank-outline.svg"
                    } `}
                    alt=""
                  />
                  <div className="desc-box">
                    <p>{t("PatientAlert.BedExitAlert-title")}</p>
                    <div className="desc">
                      <p>{t("PatientAlert.BedExitAlert-description")}</p>
                      <div
                        className="input dropdown suffix"
                        onClick={handleSensitivityDropDown}
                        ref={dropdownRef}
                      >
                        <div className="input-gp">
                          <input
                            type="text"
                            className="placeholder"
                            id="name"
                            name="name"
                            placeholder={placeholder}
                            readOnly
                          />
                          <img className="suffix" src="" alt="dropdown icon" />
                        </div>
                        <div
                          className={`list ${
                            isSensitivityDropDown & exitBedRateToggleState
                              ? "active"
                              : ""
                          }`}
                          ref={dropdownSensitivityStyleRef}
                        >
                          <div
                            className="item opt2"
                            onClick={() => handleSensitivitySelect("Low")}
                          >
                            Low
                          </div>
                          <div
                            className="item opt3"
                            onClick={() => handleSensitivitySelect("Medium")}
                          >
                            Medium
                          </div>
                          <div
                            className="item opt4"
                            onClick={() => handleSensitivitySelect("High")}
                          >
                            High
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="assistive-text">This is a line of text</div>
              </div>
            </div>
            {/* <div className="btn-gp">
              <div
                className={`text-only btn ${
                  exitBedRateToggleState ? "" : "inactive"
                }`}
              >
                <img src="" alt="" className="prefix" />
                <p className="btn-text">Save</p>
              </div>
            </div> */}
          </div>
        </div>
      </div>
      {/* 夜間累計離床次數 */}
      <div className="alertSetting" style={{ display: isUEXT ? "" : "none" }}>
        <div className="alertHead">
          <h1>{t("PatientAlert.NightBedExitCount")}</h1>
          <div
            className={`toggle ${nightBedExitToggleState ? "active" : ""}`}
            onClick={handleNightBedExitToggle}
          >
            <img
              className="line"
              src="/src/assets/toggle-line.svg"
              alt="toggle button"
            />
            <img className="dot" src="/src/assets/toggle-dot.svg" alt="" />
          </div>
        </div>
        <div className="alertOpt">
          <p className="alertDesc">
            {t("PatientAlert.NightBedExitCountDescription")}
          </p>
        </div>
      </div>
      <div className="alertSetting" style={{ display: "none" }}>
        <div className="alertHead">
          <h1>{t("PatientAlert.PostureAlerts")}</h1>
          <div
            className={`toggle ${positionToggleState ? "active" : ""}`}
            onClick={handlePositionToggle}
          >
            <img
              className="line"
              src="/src/assets/toggle-line.svg"
              alt="toggle button"
            />
            <img className="dot" src="/src/assets/toggle-dot.svg" alt="" />
          </div>
        </div>
        <div
          className="alertOpt"
          style={{ display: positionToggleState ? "" : "none" }}
        >
          <p className="alertDesc">
            {t("PatientAlert.PostureAlertsDescription")}
          </p>
          <div className="opt-list">
            <div
              className={`opt-grid position ${positionToggleState ? "active" : ""}`}
            >
              {PositionStatus.map((option) => (
                <div key={option.id} className="opt-box">
                  <div
                    className={`opt ${positionToggleState ? "on" : ""} ${
                      Array.isArray(selectedNotifications2) &&
                      selectedNotifications2.includes(option.id)
                        ? "active"
                        : ""
                    }`}
                  >
                    <img
                      src="/src/assets/checkbox-blank-outline.svg"
                      alt=""
                      onClick={() => handleNotificationCheckBox2(option.id)}
                    />
                    <div className="desc-box">
                      <p>{option.label}</p>
                      <div className="desc">
                        <p>{t("PatientAlert.PostureAlerts-description1")}</p>
                        <div className="desc-input">
                          <input
                            type="number"
                            value={
                              Array.isArray(selectedNotifications2) &&
                              selectedNotifications2.includes(option.id) &&
                              positionToggleState
                                ? inputValues[option.id]
                                : ""
                            }
                            onChange={(e) =>
                              handleInputChange(option.id, e.target.value)
                            }
                            readOnly={
                              !(
                                Array.isArray(selectedNotifications2) &&
                                selectedNotifications2.includes(option.id)
                              )
                            }
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="assistive-text">This is a line of text</div>
                </div>
              ))}
            </div>
            {/* <div className="btn-gp">
              <div
                className={`text-only btn ${
                  positionToggleState ? "" : "inactive"
                }`}
              >
                <img src="" alt="" className="prefix" />
                <p className="btn-text">Save</p>
              </div>
            </div> */}
          </div>
        </div>
        <div
          className="alertOpt"
          style={{ display: positionToggleState ? "" : "none" }} //TODO
        >
          <p className="alertDesc">
            {t("PatientAlert.RepeatedAlertDescription")}
          </p>
          <div className="opt-list">
            <div className={`opt-grid ${positionToggleState ? "active" : ""}`}>
              <div className="opt-box">
                <div
                  className={`opt ${positionToggleState ? "on" : ""} ${alertRepeatToggleState ? "active" : ""}`}
                >
                  <img
                    src="/src/assets/checkbox-blank-outline.svg"
                    alt=""
                    onClick={() => handleAlertRepeatToggle()}
                  />
                  <div className="desc-box">
                    <p>{t("PatientAlert.Limitrepeatedalerts")}</p>
                    <div className="desc">
                      <p>{t("PatientAlert.Limitrepeatedalerts-description")}</p>
                      <div className="desc-input">
                        <input
                          type="number"
                          value={alertRepeatToggleState ? debounceInput : ""}
                          onChange={handleDebounceInputChange}
                          readOnly={!positionToggleState}
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <div className="assistive-text">This is a line of text</div>
              </div>
            </div>
            {/* <div className="btn-gp">
              <div
                className={`btn text-only ${
                  alertRepeatToggleState ? "" : "inactive"
                }`}
              >
                <img src="" alt="" className="prefix" />
                <p className="btn-text">Save</p>
              </div>
            </div> */}
          </div>
        </div>
      </div>
      <div
        className="alertSetting"
        style={{
          borderBottom: respHeartBeatToggleState ? "0px" : "",
          display: "none",
        }}
      >
        {/* customize css */}
        <div className="alertHead">
          <h1>{t("PatientAlert.PhysiologicalAlerts")}</h1>
          <div
            className={`toggle ${respHeartBeatToggleState ? "active" : ""}`}
            onClick={handleRespHeartBeatToggle}
          >
            <img
              className="line"
              src="/src/assets/toggle-line.svg"
              alt="toggle button"
            />
            <img className="dot" src="/src/assets/toggle-dot.svg" alt="" />
          </div>
        </div>
        <div
          className="alertOpt"
          style={{ display: respHeartBeatToggleState ? "" : "none" }}
        >
          <p className="alertDesc">
            {t("PatientAlert.PhysiologicalAlertsDescription")}
          </p>
          <div className="opt-list">
            <div
              className={`opt-grid2 ${
                respHeartBeatToggleState ? "active" : ""
              }`}
            >
              <div className="opt-box">
                <div
                  className={`opt ${respHeartBeatToggleState ? "on" : ""} ${
                    isRnHBChecked1 ? "active" : ""
                  } `}
                >
                  <img
                    src="/src/assets/checkbox-blank-outline.svg"
                    alt=""
                    onClick={handleRnHBCheckBox1}
                  />
                  <div className="desc-box">
                    <p>{t("PatientAlert.PhysiologicalAlerts-title1")}</p>
                    <div className="desc">
                      <p>
                        {t("PatientAlert.PhysiologicalAlerts-description1")}
                      </p>
                      <div className="desc-input rpm max">
                        <input
                          type="number"
                          value={isRnHBChecked1 ? respHighInput : ""}
                          onChange={handleRespHighInputChange}
                          readOnly={!isRnHBChecked1}
                        />
                      </div>
                      <div className="desc-input rpm min">
                        <input
                          type="number"
                          value={isRnHBChecked1 ? respLowInput : ""}
                          onChange={handleRespLowInputChange}
                          readOnly={!isRnHBChecked1}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div
              className={`opt-grid2 resp-heatbeat ${
                respHeartBeatToggleState ? "active" : ""
              }`}
            >
              <div className="opt-box">
                <div
                  className={`opt ${respHeartBeatToggleState ? "on" : ""} ${
                    isRnHBChecked2 ? "active" : ""
                  } `}
                >
                  <img
                    src="/src/assets/checkbox-blank-outline.svg"
                    alt=""
                    onClick={handleRnHBCheckBox2}
                  />
                  <div className="desc-box">
                    <p>{t("PatientAlert.PhysiologicalAlerts-title2")}</p>
                    <div className="desc">
                      <p>
                        {t("PatientAlert.PhysiologicalAlerts-description2")}
                      </p>
                      <div className="desc-input hbm max">
                        <input
                          type="number"
                          value={isRnHBChecked2 ? hbHighInput : ""}
                          onChange={handleHbHighInputChange}
                          readOnly={!isRnHBChecked2}
                        />
                      </div>
                      <div className="desc-input hbm min">
                        <input
                          type="number"
                          value={isRnHBChecked2 ? hbLowInput : ""}
                          onChange={handleHbLowInputChange}
                          readOnly={!isRnHBChecked2}
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <div className="assistive-text">This is a line of text</div>
              </div>
            </div>
            {/* <div className="btn-gp">
              <div
                className={`btn text-only ${
                  respHeartBeatToggleState ? "" : "inactive"
                }`}
              >
                <img src="" alt="" className="prefix" />
                <p className="btn-text">Save</p>
              </div>
            </div> */}
          </div>
        </div>
      </div>
      {/* 翻身警報 */}
      <div
        className="alertSetting"
        style={{
          borderBottom: turnOverToggleState ? "0px" : "",
          display: isUEXT ? "none" : "",
        }}
      >
        {/* customize css */}
        <div className="alertHead">
          <h1>{t("PatientAlert.TurnOverAlert")}</h1>
          <div
            className={`toggle ${turnOverToggleState ? "active" : ""}`}
            onClick={handleTurnOverToggleState}
          >
            <img
              className="line"
              src="/src/assets/toggle-line.svg"
              alt="toggle button"
            />
            <img className="dot" src="/src/assets/toggle-dot.svg" alt="" />
          </div>
        </div>
        <div
          className="alertOpt"
          style={{ display: turnOverToggleState ? "" : "none" }} // none
        >
          <div className="opt-list">
            <div
              className={`opt-grid turn-over ${turnOverToggleState ? "active" : ""}`}
            >
              <div className="opt-box">
                <div
                  className={`opt ${turnOverToggleState ? "on" : ""} ${isTurnOverHoldTimeChecked ? "active" : ""}`}
                >
                  <img
                    src="/src/assets/checkbox-blank-outline.svg"
                    alt=""
                    onClick={() => handleTurnOverHoldTimeCheckbox()}
                  />
                  <div className="desc-box">
                    <p>{t("PatientAlert.TurnOverHoldTime")}</p>
                    <div className="desc">
                      <p>{t("PatientAlert.TurnOverHoldTimeDescription")}</p>
                      <div className="desc-input">
                        <input
                          type="number"
                          value={
                            isTurnOverHoldTimeChecked
                              ? turnOverHoldTimeInput
                              : ""
                          }
                          onChange={handleTurnOverHoldTimeInputChange}
                          readOnly={!isTurnOverHoldTimeChecked}
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <div className="assistive-text">This is a line of text</div>
              </div>
            </div>
            <div
              className={`opt-grid turn-over ${
                turnOverToggleState ? "active" : ""
              }`}
            >
              <div className="opt-box">
                <div
                  className={`opt ${turnOverToggleState ? "on" : ""} ${
                    isPressureRiskChecked ? "active" : ""
                  } `}
                >
                  <img
                    src="/src/assets/checkbox-blank-outline.svg"
                    alt=""
                    onClick={handlePressureRiskCheckbox}
                  />
                  <div className="desc-box">
                    <p>{t("PatientAlert.PressureRisk")}</p>
                    <div className="desc">
                      <p>{t("PatientAlert.PressureRiskDescription")}</p>
                      <div className="desc-input rpm max">
                        <input
                          type="number"
                          value={isPressureRiskChecked ? pressureInput : ""}
                          onChange={handlePressureInputChange}
                          readOnly={!isPressureRiskChecked}
                        />
                      </div>
                      <div className="desc-input rpm min">
                        <input
                          type="number"
                          value={
                            isPressureRiskChecked ? pressureHoldTimeInput : ""
                          }
                          onChange={handlePressureHoldTimeInputChange}
                          readOnly={!isPressureRiskChecked}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="alertSetting">
        <div className="alertOpt">
          <p className="alertDesc"></p>
          <div className="opt-list">
            <div className="btn-gp">
              <div
                className={`btn text-only`}
                onClick={() => handleUpdateAlertClicked()}
              >
                <img src="" alt="" className="prefix" />
                <p className="btn-text">{t("PatientAlert.Save")}</p>
              </div>
              {!isBatch && (
                <div
                  className="btn text-only outline"
                  id="reset"
                  onClick={handleResetAlertClicked}
                  style={{ display: isUEXT ? "" : "none" }}
                >
                  <img src="" alt="" className="prefix" />
                  <p className="btn-text">{t("PatientAlert.ResetToDefault")}</p>
                </div>
              )}
              {isBatch && (
                <div
                  className="btn text-only outline"
                  id="reset"
                  onClick={handleTurnOffAllAlertClicked}
                >
                  <img src="" alt="" className="prefix" />
                  <p className="btn-text">{t("PatientAlert.TurnOffAlert")}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const TimePicker = ({ hour, minute, onChange }) => {
  const [selectedDateTime, setSelectedDateTime] = useState(() => {
    const date = new Date();
    date.setHours(hour, minute, 0, 0); // Sets hours, minutes, seconds, and milliseconds
    return date;
  });
  const handleChange = (date) => {
    setSelectedDateTime(date);
    // Send the new hours and minutes back to the parent
    if (onChange) {
      onChange(date.getHours(), date.getMinutes());
    }
  };
  useEffect(() => {
    const date = new Date();
    date.setHours(hour, minute, 0, 0);
    setSelectedDateTime(date);
  }, [hour, minute]);
  return (
    <DatePicker
      selected={selectedDateTime}
      onChange={handleChange}
      showTimeSelect
      showTimeSelectOnly
      timeIntervals={15}
      dateFormat="h:mm aa"
      showTimeCaption={false}
    />
  );
};

export default PatientAlerts;
