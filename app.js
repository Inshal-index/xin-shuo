(function () {
    "use strict";

    var scheduleEndpoint = "https://edvozrqkfvmeqczekuvc.supabase.co/rest/v1/schedule_state?select=schedule,week_number&singleton=eq.true";
    var scheduleApiKey = "sb_publishable_jU1sWeeU4dc_1KjBp07hBg_-cVpFJX2";
    var days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
    var lectureTimes = [
        "8:50 AM–10:20 AM",
        "10:30 AM–12:00 PM",
        "2:00 PM–3:30 PM",
        "3:50 PM–5:20 PM",
        "7:00 PM–8:30 PM"
    ];
    var attendanceStatuses = ["Late", "Present", "Absent", "On leave"];
    var attendanceSummaryOrder = ["Present", "Late", "Absent", "On leave"];
    var studentCount = 17;
    var storageKey = "student-attendance-sheet-v1";
    var studentNames = [
        "Inshal 余新硕",
        "Mariyum 吗欣妍",
        "Naseerud din 丁南瑞",
        "Husnain 湖书宇",
        "Ihtisham 贺亭山",
        "Arzoo 司茹",
        "Waleed 李一航",
        "HAFIZ 艾海飞",
        "Sahil 库马尔",
        "Taha 穆 浩",
        "Farain 范 瑞 松",
        "Fatima Rao Eman 冯 婷 婷",
        "Moiz 白 默 泽",
        "Muntazir 安之贺",
        "Ahmed Shayan 艾 夏 阳",
        "Shoaib",
        "Imran"
    ];
    var customColumns = [];
    var savedAttendance = [];
    var savedExtraValues = [];
    var gridHeader = document.getElementById("grid-header");
    var gridBody = document.getElementById("grid-body");
    var gridCount = document.getElementById("grid-count");
    var scheduleStatus = document.getElementById("schedule-status");
    var saveStatus = document.getElementById("save-status");
    var attendanceSummaryCounts = {
        "Present": document.getElementById("count-present"),
        "Late": document.getElementById("count-late"),
        "Absent": document.getElementById("count-absent"),
        "On leave": document.getElementById("count-leave")
    };
    var refreshButton = document.getElementById("refresh-schedule");
    var endDayButton = document.getElementById("end-day");
    var previousDayButton = document.getElementById("previous-day");
    var saveSheetButton = document.getElementById("save-sheet");
    var weekEndDialog = document.getElementById("week-end-dialog");
    var downloadBeforeResetButton = document.getElementById("download-before-reset");
    var confirmWeekResetButton = document.getElementById("confirm-week-reset");
    var closedDays = [];
    var activeDay = null;
    var activeWeekKey = null;
    var isViewingPreviousDay = false;
    var viewingDay = null;
    var viewingWeekKey = null;
    var legacyAttendanceAvailable = false;
    var currentScheduleState = null;
    var hasSchedule = false;
    var isRefreshing = false;
    var currentLectures = null;
    var currentLectureMessage = "Loading schedule…";

    function restoreSavedSheet() {
        try {
            var storedState = window.localStorage.getItem(storageKey);
            if (!storedState) {
                return;
            }

            var state = JSON.parse(storedState);
            var validState = state && (state.version === 1 || state.version === 2) &&
                Number.isInteger(state.studentCount) && state.studentCount > 0 &&
                Array.isArray(state.customColumns) &&
                state.customColumns.every(function (label) {
                    return typeof label === "string";
                }) &&
                Array.isArray(state.attendance) &&
                state.attendance.every(function (row) {
                    return row && typeof row === "object" && !Array.isArray(row) &&
                        Object.keys(row).every(function (key) {
                            return row[key] === "" || attendanceStatuses.indexOf(row[key]) !== -1;
                        });
                }) &&
                Array.isArray(state.extraValues) &&
                state.extraValues.every(function (row) {
                    return Array.isArray(row) && row.every(function (value) {
                        return typeof value === "string";
                    });
                }) &&
                (state.version === 1 || (
                    (state.activeDay === null || days.indexOf(state.activeDay) !== -1) &&
                    (state.activeWeekKey === null ||
                        /^\d{4}-\d{2}-\d{2}$/.test(state.activeWeekKey)) &&
                    Array.isArray(state.closedDays) &&
                    state.closedDays.every(function (closedDay) {
                        return closedDay && typeof closedDay === "object" &&
                            days.indexOf(closedDay.day) !== -1 &&
                            /^\d{4}-\d{2}-\d{2}$/.test(closedDay.weekKey) &&
                            /^\d{4}-\d{2}-\d{2}$/.test(closedDay.date) &&
                            Array.isArray(closedDay.lectures) &&
                            closedDay.lectures.every(function (lecture) {
                                return lecture && typeof lecture.key === "string" &&
                                    typeof lecture.course === "string" &&
                                    typeof lecture.time === "string" &&
                                    (typeof lecture.legacyKey === "undefined" ||
                                        typeof lecture.legacyKey === "string");
                            }) &&
                            Array.isArray(closedDay.attendance) &&
                            closedDay.attendance.every(function (row) {
                                return row && typeof row === "object" &&
                                    !Array.isArray(row) &&
                                    Object.keys(row).every(function (key) {
                                        return row[key] === "" ||
                                            attendanceStatuses.indexOf(row[key]) !== -1;
                                    });
                            });
                    })
                ));

            if (!validState) {
                throw new Error("Saved sheet data has an invalid format.");
            }

            studentCount = state.studentCount;
            customColumns = state.customColumns;
            savedAttendance = state.attendance;
            savedExtraValues = state.extraValues;
            legacyAttendanceAvailable = state.attendance.some(function (row) {
                return Object.keys(row).some(function (key) {
                    return /^\d+\|(Monday|Tuesday|Wednesday|Thursday|Friday)\|/.test(key);
                });
            });
            if (state.version === 2) {
                activeDay = state.activeDay;
                activeWeekKey = state.activeWeekKey;
                closedDays = state.closedDays;
                if (activeWeekKey && closedDays.some(function (closedDay) {
                    return closedDay.day === "Friday" && closedDay.weekKey < activeWeekKey;
                })) {
                    legacyAttendanceAvailable = false;
                }
            }
            saveStatus.textContent = "Saved entries restored from this browser.";
        } catch (error) {
            saveStatus.textContent = "Could not load saved entries: " + error.message;
        }
    }

    function saveSheetState() {
        var attendance = savedAttendance.map(function (row) {
            var copy = {};
            Object.keys(row).forEach(function (key) {
                copy[key] = row[key];
            });
            return copy;
        });
        var extraValues = [];

        Array.prototype.forEach.call(gridBody.rows, function (row, rowIndex) {
            var rowAttendance = attendance[rowIndex] || {};
            Array.prototype.forEach.call(row.querySelectorAll(".lecture-cell"), function (cell) {
                var select = cell.querySelector(".attendance-select");
                if (select && cell.dataset.lectureKey) {
                    rowAttendance[cell.dataset.lectureKey] = select.value;
                }
            });
            attendance[rowIndex] = rowAttendance;
            extraValues[rowIndex] = Array.prototype.map.call(
                row.querySelectorAll(".extra-cell"),
                function (cell) {
                    return cell.textContent;
                }
            );
        });

        attendance.length = studentCount;
        customColumns = Array.prototype.map.call(
            gridHeader.querySelectorAll(".extra-heading"),
            function (cell) {
                return cell.textContent;
            }
        );
        savedAttendance = attendance;
        savedExtraValues = extraValues;
        var closedDaysForSave = closedDays;

        if (isViewingPreviousDay) {
            var existingSnapshotIndex = -1;
            for (var snapshotIndex = 0; snapshotIndex < closedDays.length; snapshotIndex += 1) {
                if (closedDays[snapshotIndex].day === viewingDay &&
                    closedDays[snapshotIndex].weekKey === viewingWeekKey) {
                    existingSnapshotIndex = snapshotIndex;
                    break;
                }
            }

            var lectures = (currentLectures || []).map(function (lecture) {
                return {
                    key: lecture.key,
                    legacyKey: lecture.legacyKey || "",
                    course: lecture.course,
                    time: lecture.time
                };
            });
            var existingSnapshot = existingSnapshotIndex < 0
                ? null
                : closedDays[existingSnapshotIndex];
            var attendanceSnapshot = attendance.map(function (row) {
                var rowValues = {};
                lectures.forEach(function (lecture) {
                    rowValues[lecture.key] = row[lecture.key] || "";
                });
                return rowValues;
            });
            var updatedSnapshot = {
                day: viewingDay,
                date: existingSnapshot ? existingSnapshot.date : currentDateInChina(),
                weekKey: viewingWeekKey,
                lectures: lectures,
                attendance: attendanceSnapshot
            };

            closedDaysForSave = closedDays.slice();
            if (existingSnapshotIndex < 0) {
                closedDaysForSave.push(updatedSnapshot);
            } else {
                closedDaysForSave[existingSnapshotIndex] = updatedSnapshot;
            }
        }

        try {
            window.localStorage.setItem(storageKey, JSON.stringify({
                version: 2,
                studentCount: studentCount,
                customColumns: customColumns,
                attendance: savedAttendance,
                extraValues: savedExtraValues,
                activeDay: activeDay,
                activeWeekKey: activeWeekKey,
                closedDays: closedDaysForSave
            }));
            closedDays = closedDaysForSave;
            saveStatus.textContent = isViewingPreviousDay
                ? "Previous day's changes saved in this browser."
                : "Changes saved in this browser.";
            return true;
        } catch (error) {
            saveStatus.textContent = "Could not save entries in this browser: " + error.message;
            return false;
        }
    }

    function makeCell(tagName, value, editable, className) {
        var cell = document.createElement(tagName);
        cell.textContent = value;

        if (editable) {
            cell.contentEditable = "true";
            cell.spellcheck = false;
        }

        if (className) {
            cell.className = className;
        }

        return cell;
    }

    function createHeader() {
        var row = document.createElement("tr");
        var cell = makeCell("th", "Student", false, "");
        cell.scope = "col";
        row.appendChild(cell);
        gridHeader.appendChild(row);
    }

    function createStudentRow(number) {
        var row = document.createElement("tr");
        var studentName = studentNames[number - 1] || "Student " + number;
        var studentCell = makeCell("td", studentName, false, "student-name");
        studentCell.setAttribute("aria-label", "Student name");
        row.appendChild(studentCell);
        return row;
    }

    function createAttendanceSelect(value, label) {
        var select = document.createElement("select");
        var selectedStatus = value || "Present";
        select.className = "attendance-select";
        select.setAttribute("aria-label", label);
        select.dataset.status = selectedStatus;
        select.addEventListener("change", function () {
            select.dataset.status = select.value;
            saveSheetState();
            updateAttendanceSummary();
        });

        var placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "Select status";
        placeholder.disabled = true;
        select.appendChild(placeholder);

        attendanceStatuses.forEach(function (status) {
            var option = document.createElement("option");
            option.value = status;
            option.textContent = status;
            select.appendChild(option);
        });

        select.value = selectedStatus;
        return select;
    }

    function updateAttendanceSummary() {
        var counts = {
            "Present": 0,
            "Late": 0,
            "Absent": 0,
            "On leave": 0
        };
        Array.prototype.forEach.call(
            gridBody.querySelectorAll(".attendance-select"),
            function (select) {
                if (Object.prototype.hasOwnProperty.call(counts, select.value)) {
                    counts[select.value] += 1;
                }
            }
        );

        attendanceSummaryOrder.forEach(function (status) {
            attendanceSummaryCounts[status].textContent = counts[status];
        });
    }

    function updateDimensions() {
        var columnCount = gridHeader.rows[0].cells.length;
        gridCount.textContent =
            columnCount + (columnCount === 1 ? " column · " : " columns · ") +
            studentCount + (studentCount === 1 ? " student" : " students");
    }

    function renderGridColumns() {
        var previousRows = Array.prototype.map.call(gridBody.rows, function (row) {
            var lectureValues = {};
            Array.prototype.forEach.call(row.querySelectorAll(".lecture-cell"), function (cell) {
                if (cell.dataset.lectureKey) {
                    var select = cell.querySelector(".attendance-select");
                    lectureValues[cell.dataset.lectureKey] = select ? select.value : cell.textContent;
                }
            });

            return {
                row: row,
                studentCell: row.cells[0],
                lectureValues: lectureValues,
                extraCells: Array.prototype.slice.call(row.querySelectorAll(".extra-cell"))
            };
        });

        var lectures = currentLectures && currentLectures.length
            ? currentLectures
            : [{ key: "__schedule-status__", course: currentLectureMessage, time: "", placeholder: true }];
        var headerRow = gridHeader.rows[0];
        headerRow.replaceChildren();

        var studentHeader = makeCell("th", "Student", false, "");
        studentHeader.scope = "col";
        headerRow.appendChild(studentHeader);

        lectures.forEach(function (lecture) {
            var header = makeCell("th", "", false, lecture.placeholder ? "lecture-placeholder" : "lecture-heading");
            header.scope = "col";

            if (lecture.placeholder) {
                header.textContent = lecture.course;
            } else {
                var course = document.createElement("span");
                course.className = "lecture-course";
                course.textContent = lecture.course;

                var time = document.createElement("span");
                time.className = "lecture-time";
                time.textContent = lecture.time;

                header.appendChild(course);
                header.appendChild(time);
            }

            headerRow.appendChild(header);
        });

        customColumns.forEach(function (label) {
            var header = makeCell("th", label, true, "extra-heading");
            header.scope = "col";
            headerRow.appendChild(header);
        });

        previousRows.forEach(function (entry, rowIndex) {
            entry.row.replaceChildren(entry.studentCell);

            lectures.forEach(function (lecture) {
                var cell = makeCell(
                    "td",
                    lecture.placeholder ? lecture.course : "",
                    false,
                    lecture.placeholder ? "lecture-cell lecture-placeholder" : "lecture-cell"
                );
                cell.dataset.lectureKey = lecture.key;
                cell.setAttribute(
                    "aria-label",
                    lecture.placeholder
                        ? lecture.course
                        : entry.studentCell.textContent + ", " + lecture.course + " attendance"
                );
                if (!lecture.placeholder) {
                    var attendanceValue;
                    var savedRow = savedAttendance[rowIndex];
                    if (savedRow &&
                        Object.prototype.hasOwnProperty.call(savedRow, lecture.key)) {
                        attendanceValue = savedRow[lecture.key];
                    } else if (Object.prototype.hasOwnProperty.call(
                        entry.lectureValues,
                        lecture.key
                    )) {
                        attendanceValue = entry.lectureValues[lecture.key];
                    } else if (legacyAttendanceAvailable && savedRow && lecture.legacyKey) {
                        attendanceValue = savedRow[lecture.legacyKey];
                    }
                    cell.appendChild(createAttendanceSelect(
                        attendanceValue,
                        entry.studentCell.textContent + ", " + lecture.course + " attendance"
                    ));
                }
                entry.row.appendChild(cell);
            });

            customColumns.forEach(function (label, columnIndex) {
                var savedValue = savedExtraValues[rowIndex] &&
                    savedExtraValues[rowIndex][columnIndex];
                var cell = entry.extraCells[columnIndex] ||
                    makeCell("td", savedValue || "", true, "extra-cell");
                cell.setAttribute(
                    "aria-label",
                    entry.studentCell.textContent + ", " + label
                );
                entry.row.appendChild(cell);
            });
        });

        updateDimensions();
        updateAttendanceSummary();
    }

    function isScheduledForWeek(weekText, currentWeek) {
        var text = String(weekText || "").trim();
        if (!text || /\b(all|every)\s+weeks?\b/i.test(text)) {
            return true;
        }

        var periods = text.match(/\d+\s*(?:-\s*\d+)?/g) || [];
        if (periods.length === 0) {
            return true;
        }

        return periods.some(function (period) {
            var bounds = period.match(/(\d+)\s*(?:-\s*(\d+))?/);
            var first = Number(bounds[1]);
            var last = bounds[2] ? Number(bounds[2]) : first;
            return currentWeek >= first && currentWeek <= last;
        });
    }

    function validateScheduleState(state) {
        if (!state || !Array.isArray(state.schedule) || state.schedule.length !== lectureTimes.length) {
            throw new Error("The linked timetable has an invalid schedule format.");
        }

        if (!Number.isInteger(state.week_number) || state.week_number < 1 || state.week_number > 53) {
            throw new Error("The linked timetable has an invalid week number.");
        }

        state.schedule.forEach(function (period) {
            if (!Array.isArray(period) || period.length !== days.length) {
                throw new Error("The linked timetable is missing weekday data.");
            }

            period.forEach(function (lectures) {
                if (!Array.isArray(lectures) || !lectures.every(function (lecture) {
                    return lecture && typeof lecture.course === "string" &&
                        typeof lecture.weeks === "string";
                })) {
                    throw new Error("The linked timetable contains an invalid lecture.");
                }
            });
        });
    }

    function currentDayInChina() {
        return new Intl.DateTimeFormat("en-US", {
            timeZone: "Asia/Shanghai",
            weekday: "long"
        }).format(new Date());
    }

    function currentDateInChina() {
        var dateParts = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Shanghai",
            year: "numeric",
            month: "2-digit",
            day: "2-digit"
        }).formatToParts(new Date());
        var parts = {};
        dateParts.forEach(function (part) {
            parts[part.type] = part.value;
        });
        return parts.year + "-" + parts.month + "-" + parts.day;
    }

    function weekKeyForDate(dateKey) {
        var parts = dateKey.split("-").map(Number);
        var date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
        var daysSinceMonday = (date.getUTCDay() + 6) % 7;
        date.setUTCDate(date.getUTCDate() - daysSinceMonday);
        return date.toISOString().slice(0, 10);
    }

    function nextWeekKey(weekKey) {
        var parts = weekKey.split("-").map(Number);
        var date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + 7));
        return date.toISOString().slice(0, 10);
    }

    function currentTimeInChina() {
        return new Intl.DateTimeFormat("en-US", {
            timeZone: "Asia/Shanghai",
            hour: "numeric",
            minute: "2-digit"
        }).format(new Date());
    }

    function lecturesForToday(state, dayIndex, day, weekKey) {
        var lectures = [];
        var attendanceWeekKey = weekKey || activeWeekKey;
        state.schedule.forEach(function (period, periodIndex) {
            period[dayIndex].forEach(function (lecture, lectureIndex) {
                if (lecture.course.trim() && isScheduledForWeek(lecture.weeks, state.week_number)) {
                    lectures.push({
                        key: attendanceWeekKey + "|" + state.week_number + "|" + day + "|" +
                            periodIndex + "|" + lectureIndex + "|" + lecture.course,
                        legacyKey: state.week_number + "|" + day + "|" + periodIndex + "|" +
                            lectureIndex + "|" + lecture.course,
                        time: lectureTimes[periodIndex],
                        course: lecture.course.trim()
                    });
                }
            });
        });
        return lectures;
    }

    function captureDaySnapshot() {
        var attendance = Array.prototype.map.call(gridBody.rows, function (row) {
            var rowAttendance = {};
            Array.prototype.forEach.call(row.querySelectorAll(".lecture-cell"), function (cell) {
                var select = cell.querySelector(".attendance-select");
                if (select && cell.dataset.lectureKey) {
                    rowAttendance[cell.dataset.lectureKey] = select.value;
                }
            });
            return rowAttendance;
        });

        return {
            day: activeDay,
            date: currentDateInChina(),
            weekKey: activeWeekKey,
            lectures: (currentLectures || []).map(function (lecture) {
                return {
                    key: lecture.key,
                    legacyKey: lecture.legacyKey || "",
                    course: lecture.course,
                    time: lecture.time
                };
            }),
            attendance: attendance
        };
    }

    function captureSavedDaySnapshot(day, weekKey, lectures) {
        var attendance = [];
        for (var rowIndex = 0; rowIndex < studentCount; rowIndex += 1) {
            var savedRow = savedAttendance[rowIndex] || {};
            var rowAttendance = {};
            lectures.forEach(function (lecture) {
                var value = savedRow[lecture.key];
                if (typeof value === "undefined" && legacyAttendanceAvailable) {
                    value = savedRow[lecture.legacyKey];
                }
                rowAttendance[lecture.key] = value || "Present";
            });
            attendance.push(rowAttendance);
        }

        return {
            day: day,
            date: currentDateInChina(),
            weekKey: weekKey,
            lectures: lectures.map(function (lecture) {
                return {
                    key: lecture.key,
                    legacyKey: lecture.legacyKey || "",
                    course: lecture.course,
                    time: lecture.time
                };
            }),
            attendance: attendance
        };
    }

    function renderActiveDay() {
        isViewingPreviousDay = false;
        viewingDay = null;
        viewingWeekKey = null;
        var dayIndex = days.indexOf(activeDay);
        currentLectures = lecturesForToday(currentScheduleState, dayIndex, activeDay);
        currentLectureMessage = "No lectures scheduled today.";
        renderGridColumns();
        scheduleStatus.className = "success";
        scheduleStatus.textContent = activeDay + " · Week " + currentScheduleState.week_number +
            " · " + currentLectures.length +
            (currentLectures.length === 1 ? " lecture" : " lectures") +
            " · Updated " + currentTimeInChina();
        updateDayNavigationControls();
    }

    function updateDayNavigationControls() {
        endDayButton.disabled = false;
        saveSheetButton.disabled = false;
        previousDayButton.textContent = isViewingPreviousDay && viewingDay === "Monday"
            ? "Current day"
            : "Previous day";
        previousDayButton.setAttribute(
            "aria-label",
            isViewingPreviousDay && viewingDay === "Monday"
                ? "Return to the current day"
                : "View the previous day"
        );
        previousDayButton.disabled = !isViewingPreviousDay && days.indexOf(activeDay) === 0;
    }

    function renderPreviousDayView() {
        currentLectures = lecturesForToday(
            currentScheduleState,
            days.indexOf(viewingDay),
            viewingDay,
            viewingWeekKey
        );
        currentLectureMessage = "No lectures scheduled on the previous day.";
        renderGridColumns();
        scheduleStatus.className = "success";
        scheduleStatus.textContent = viewingDay + " · Week " + currentScheduleState.week_number +
            " · Previous day (editable)";
        updateDayNavigationControls();
    }

    function viewPreviousDay() {
        if (isViewingPreviousDay && viewingDay === "Monday") {
            renderActiveDay();
            return;
        }

        if (isViewingPreviousDay) {
            viewingDay = days[days.indexOf(viewingDay) - 1];
        } else {
            var activeDayIndex = days.indexOf(activeDay);
            if (activeDayIndex <= 0) {
                return;
            }
            viewingDay = days[activeDayIndex - 1];
            viewingWeekKey = activeWeekKey;
        }

        isViewingPreviousDay = true;
        renderPreviousDayView();
    }

    async function refreshSchedule() {
        if (isRefreshing) {
            return;
        }

        isRefreshing = true;
        refreshButton.disabled = true;
        scheduleStatus.className = "";
        scheduleStatus.textContent = hasSchedule ? "Refreshing the live schedule…" : "Loading the weekly lecture schedule…";

        var controller = new AbortController();
        var timeout = window.setTimeout(function () {
            controller.abort();
        }, 12000);

        try {
            var response = await fetch(scheduleEndpoint, {
                cache: "no-store",
                headers: {
                    apikey: scheduleApiKey,
                    Authorization: "Bearer " + scheduleApiKey
                },
                signal: controller.signal
            });

            if (!response.ok) {
                throw new Error("The timetable service returned HTTP " + response.status + ".");
            }

            var result = await response.json();
            if (!Array.isArray(result) || result.length === 0) {
                throw new Error("No shared timetable is published yet.");
            }

            var state = result[0];
            validateScheduleState(state);

            currentScheduleState = state;
            if (!activeDay) {
                var today = currentDayInChina();
                activeDay = days.indexOf(today) < 0 ? "Monday" : today;
            }
            if (!activeWeekKey) {
                activeWeekKey = weekKeyForDate(currentDateInChina());
            }
            if (isViewingPreviousDay && viewingDay) {
                renderPreviousDayView();
            } else {
                renderActiveDay();
            }
            hasSchedule = true;
        } catch (error) {
            scheduleStatus.className = "error";
            scheduleStatus.textContent = hasSchedule
                ? "Could not refresh the schedule; showing the last loaded data. " + error.message
                : "Schedule unavailable: " + error.message;
            if (!hasSchedule) {
                currentLectures = null;
                currentLectureMessage = "Schedule unavailable.";
                renderGridColumns();
                endDayButton.disabled = true;
            }
        } finally {
            window.clearTimeout(timeout);
            isRefreshing = false;
            refreshButton.disabled = false;
        }
    }

    function escapeXml(value) {
        return String(value)
            .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&apos;");
    }

    function columnName(index) {
        var name = "";
        var number = index + 1;
        while (number > 0) {
            number -= 1;
            name = String.fromCharCode(65 + (number % 26)) + name;
            number = Math.floor(number / 26);
        }
        return name;
    }

    function makeWorksheetXml(rows, filterRowCount) {
        var worksheetRows = rows.map(function (row, rowIndex) {
            var cells = row.map(function (value, columnIndex) {
                var reference = columnName(columnIndex) + (rowIndex + 1);
                return '<c r="' + reference + '" s="' + value.style +
                    '" t="inlineStr"><is><t xml:space="preserve">' +
                    escapeXml(value.value) + "</t></is></c>";
            }).join("");
            var height = rowIndex === 0 ? 30 : 24;
            return '<row r="' + (rowIndex + 1) + '" ht="' + height +
                '" customHeight="1">' + cells + "</row>";
        }).join("");
        var maxColumnCount = rows.reduce(function (maximum, row) {
            return Math.max(maximum, row.length);
        }, 1);
        var lastCell = columnName(maxColumnCount - 1) + rows.length;
        var lastFilterCell = columnName(maxColumnCount - 1) + filterRowCount;
        var columnWidths = '<col min="1" max="1" width="28" customWidth="1"/>';
        if (maxColumnCount > 1) {
            columnWidths += '<col min="2" max="' + maxColumnCount +
                '" width="24" customWidth="1"/>';
        }

        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
            '<dimension ref="A1:' + lastCell + '"/>' +
            '<sheetViews><sheetView workbookViewId="0">' +
            '<pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/>' +
            '<selection pane="bottomRight" activeCell="B2" sqref="B2"/>' +
            '</sheetView></sheetViews>' +
            '<sheetFormatPr defaultRowHeight="24"/><cols>' + columnWidths + '</cols>' +
            "<sheetData>" + worksheetRows + "</sheetData>" +
            '<autoFilter ref="A1:' + lastFilterCell + '"/></worksheet>';
    }

    function makeStylesXml() {
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
            '<fonts count="7">' +
            '<font><sz val="11"/><color rgb="FF242824"/><name val="Calibri"/></font>' +
            '<font><b/><sz val="11"/><color rgb="FF2E4434"/><name val="Calibri"/></font>' +
            '<font><b/><sz val="11"/><color rgb="FF2A3C30"/><name val="Calibri"/></font>' +
            '<font><b/><sz val="11"/><color rgb="FF166534"/><name val="Calibri"/></font>' +
            '<font><b/><sz val="11"/><color rgb="FF9A3412"/><name val="Calibri"/></font>' +
            '<font><b/><sz val="11"/><color rgb="FF991B1B"/><name val="Calibri"/></font>' +
            '<font><b/><sz val="11"/><color rgb="FF1E40AF"/><name val="Calibri"/></font>' +
            '</fonts>' +
            '<fills count="7">' +
            '<fill><patternFill patternType="none"/></fill>' +
            '<fill><patternFill patternType="gray125"/></fill>' +
            '<fill><patternFill patternType="solid"><fgColor rgb="FFEDF3EE"/><bgColor indexed="64"/></patternFill></fill>' +
            '<fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/><bgColor indexed="64"/></patternFill></fill>' +
            '<fill><patternFill patternType="solid"><fgColor rgb="FFFFEDD5"/><bgColor indexed="64"/></patternFill></fill>' +
            '<fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/><bgColor indexed="64"/></patternFill></fill>' +
            '<fill><patternFill patternType="solid"><fgColor rgb="FFDBEAFE"/><bgColor indexed="64"/></patternFill></fill>' +
            '</fills>' +
            '<borders count="2">' +
            '<border><left/><right/><top/><bottom/><diagonal/></border>' +
            '<border><left style="thin"><color rgb="FFE4E9E5"/></left>' +
            '<right style="thin"><color rgb="FFE4E9E5"/></right>' +
            '<top style="thin"><color rgb="FFE4E9E5"/></top>' +
            '<bottom style="thin"><color rgb="FFE4E9E5"/></bottom><diagonal/></border>' +
            '</borders>' +
            '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
            '<cellXfs count="8">' +
            '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
            '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>' +
            '<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
            '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
            '<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
            '<xf numFmtId="0" fontId="4" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
            '<xf numFmtId="0" fontId="5" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
            '<xf numFmtId="0" fontId="6" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
            '</cellXfs>' +
            '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
            '</styleSheet>';
    }

    function crc32(bytes) {
        var crc = 0xFFFFFFFF;
        for (var index = 0; index < bytes.length; index += 1) {
            crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[index]) & 0xFF];
        }
        return (crc ^ 0xFFFFFFFF) >>> 0;
    }

    function concatenateBytes(parts) {
        var totalLength = parts.reduce(function (total, part) {
            return total + part.length;
        }, 0);
        var output = new Uint8Array(totalLength);
        var offset = 0;
        parts.forEach(function (part) {
            output.set(part, offset);
            offset += part.length;
        });
        return output;
    }

    function createZip(files) {
        var encoder = new TextEncoder();
        var localParts = [];
        var centralParts = [];
        var localOffset = 0;
        var now = new Date();
        var dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
        var dosDate = ((Math.max(1980, now.getFullYear()) - 1980) << 9) |
            ((now.getMonth() + 1) << 5) | now.getDate();

        files.forEach(function (file) {
            var name = encoder.encode(file.name);
            var content = encoder.encode(file.content);
            var checksum = crc32(content);
            var localHeader = new Uint8Array(30 + name.length);
            var localView = new DataView(localHeader.buffer);
            localView.setUint32(0, 0x04034B50, true);
            localView.setUint16(4, 20, true);
            localView.setUint16(6, 0x0800, true);
            localView.setUint16(8, 0, true);
            localView.setUint16(10, dosTime, true);
            localView.setUint16(12, dosDate, true);
            localView.setUint32(14, checksum, true);
            localView.setUint32(18, content.length, true);
            localView.setUint32(22, content.length, true);
            localView.setUint16(26, name.length, true);
            localView.setUint16(28, 0, true);
            localHeader.set(name, 30);
            localParts.push(localHeader, content);

            var centralHeader = new Uint8Array(46 + name.length);
            var centralView = new DataView(centralHeader.buffer);
            centralView.setUint32(0, 0x02014B50, true);
            centralView.setUint16(4, 20, true);
            centralView.setUint16(6, 20, true);
            centralView.setUint16(8, 0x0800, true);
            centralView.setUint16(10, 0, true);
            centralView.setUint16(12, dosTime, true);
            centralView.setUint16(14, dosDate, true);
            centralView.setUint32(16, checksum, true);
            centralView.setUint32(20, content.length, true);
            centralView.setUint32(24, content.length, true);
            centralView.setUint16(28, name.length, true);
            centralView.setUint16(30, 0, true);
            centralView.setUint16(32, 0, true);
            centralView.setUint16(34, 0, true);
            centralView.setUint16(36, 0, true);
            centralView.setUint32(38, 0, true);
            centralView.setUint32(42, localOffset, true);
            centralHeader.set(name, 46);
            centralParts.push(centralHeader);
            localOffset += localHeader.length + content.length;
        });

        var centralDirectory = concatenateBytes(centralParts);
        var endRecord = new Uint8Array(22);
        var endView = new DataView(endRecord.buffer);
        endView.setUint32(0, 0x06054B50, true);
        endView.setUint16(4, 0, true);
        endView.setUint16(6, 0, true);
        endView.setUint16(8, files.length, true);
        endView.setUint16(10, files.length, true);
        endView.setUint32(12, centralDirectory.length, true);
        endView.setUint32(16, localOffset, true);
        endView.setUint16(20, 0, true);

        return concatenateBytes(localParts.concat([centralDirectory, endRecord]));
    }

    var crcTable = (function () {
        var table = new Uint32Array(256);
        for (var index = 0; index < table.length; index += 1) {
            var value = index;
            for (var bit = 0; bit < 8; bit += 1) {
                value = (value & 1) ? (0xEDB88320 ^ (value >>> 1)) : (value >>> 1);
            }
            table[index] = value >>> 0;
        }
        return table;
    }());

    function buildWeeklyWorkbookData() {
        var activeSnapshot = null;
        if (hasSchedule && activeDay) {
            activeSnapshot = isViewingPreviousDay
                ? captureSavedDaySnapshot(
                    activeDay,
                    activeWeekKey,
                    lecturesForToday(
                        currentScheduleState,
                        days.indexOf(activeDay),
                        activeDay,
                        activeWeekKey
                    )
                )
                : captureDaySnapshot();
        }
        var activeHasAttendance = activeSnapshot && activeSnapshot.attendance.some(function (row) {
            return Object.keys(row).some(function (key) {
                return row[key] !== "";
            });
        });
        var activeWeekHasClosedDays = closedDays.some(function (closedDay) {
            return closedDay.weekKey === activeWeekKey;
        });
        var weekKey = activeWeekKey;
        if (!activeWeekHasClosedDays && !activeHasAttendance && closedDays.length > 0) {
            weekKey = closedDays[closedDays.length - 1].weekKey;
        }

        var snapshots = closedDays.filter(function (closedDay) {
            return closedDay.weekKey === weekKey;
        });
        if (activeSnapshot && activeSnapshot.weekKey === weekKey &&
            !snapshots.some(function (closedDay) {
                return closedDay.day === activeSnapshot.day;
            }) && (snapshots.length === 0 || activeHasAttendance)) {
            snapshots.push(activeSnapshot);
        }
        snapshots.sort(function (left, right) {
            return days.indexOf(left.day) - days.indexOf(right.day);
        });

        var rows = [];
        var header = [{ value: "Student", style: 1 }];
        snapshots.forEach(function (snapshot) {
            snapshot.lectures.forEach(function (lecture) {
                header.push({
                    value: snapshot.day + " · " + lecture.course + " · " + lecture.time,
                    style: 1
                });
            });
        });
        if (header.length === 1) {
            header.push({ value: "No attendance entries", style: 1 });
        }
        rows.push(header);

        var totals = {
            "Present": 0,
            "Late": 0,
            "Absent": 0,
            "On leave": 0
        };
        for (var studentIndex = 0; studentIndex < studentCount; studentIndex += 1) {
            var studentRow = [{
                value: studentNames[studentIndex] || "Student " + (studentIndex + 1),
                style: 2
            }];
            snapshots.forEach(function (snapshot) {
                var studentAttendance = snapshot.attendance[studentIndex] || {};
                snapshot.lectures.forEach(function (lecture) {
                    var value = studentAttendance[lecture.key] || "";
                    var style = {
                        "Present": 4,
                        "Late": 5,
                        "Absent": 6,
                        "On leave": 7
                    }[value] || 3;
                    if (Object.prototype.hasOwnProperty.call(totals, value)) {
                        totals[value] += 1;
                    }
                    studentRow.push({ value: value, style: style });
                });
            });
            rows.push(studentRow);
        }

        rows.push([{ value: "", style: 0 }]);
        rows.push([{ value: "Weekly attendance totals (by lecture entry)", style: 1 }]);
        attendanceSummaryOrder.forEach(function (status) {
            var style = {
                "Present": 4,
                "Late": 5,
                "Absent": 6,
                "On leave": 7
            }[status];
            rows.push([
                { value: status, style: style },
                { value: String(totals[status]), style: style }
            ]);
        });

        return { rows: rows, weekKey: weekKey };
    }

    function buildWorkbookBytes(rows) {
        var filterRowCount = studentCount + 1;
        var contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
            '<Default Extension="xml" ContentType="application/xml"/>' +
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
            '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
            "</Types>";
        var rootRelationships = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
            "</Relationships>";
        var workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
            '<sheets><sheet name="Attendance" sheetId="1" r:id="rId1"/></sheets></workbook>';
        var workbookRelationships = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
            '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
            "</Relationships>";

        return createZip([
            { name: "[Content_Types].xml", content: contentTypes },
            { name: "_rels/.rels", content: rootRelationships },
            { name: "xl/workbook.xml", content: workbook },
            { name: "xl/_rels/workbook.xml.rels", content: workbookRelationships },
            { name: "xl/styles.xml", content: makeStylesXml() },
            { name: "xl/worksheets/sheet1.xml", content: makeWorksheetXml(rows, filterRowCount) }
        ]);
    }

    function resetWeekAfterBackup() {
        var previousDay = activeDay;
        var previousWeekKey = activeWeekKey;
        var previousClosedDays = closedDays;
        var previousAttendance = savedAttendance;
        var previousCustomColumns = customColumns;
        var previousExtraValues = savedExtraValues;
        var previousLegacyAttendanceAvailable = legacyAttendanceAvailable;

        activeDay = "Monday";
        activeWeekKey = nextWeekKey(activeWeekKey);
        closedDays = [];
        savedAttendance = [];
        customColumns = [];
        savedExtraValues = [];
        legacyAttendanceAvailable = false;
        renderActiveDay();

        if (!saveSheetState()) {
            activeDay = previousDay;
            activeWeekKey = previousWeekKey;
            closedDays = previousClosedDays;
            savedAttendance = previousAttendance;
            customColumns = previousCustomColumns;
            savedExtraValues = previousExtraValues;
            legacyAttendanceAvailable = previousLegacyAttendanceAvailable;
            renderActiveDay();
            return false;
        }

        saveStatus.textContent = "Attendance reset to Present defaults. Monday is now open.";
        return true;
    }

    function downloadWorkbook() {
        saveStatus.textContent = "";
        try {
            var weeklyData = buildWeeklyWorkbookData();
            var bytes = buildWorkbookBytes(weeklyData.rows);
            var blob = new Blob([bytes], {
                type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            });
            var link = document.createElement("a");
            var url = URL.createObjectURL(blob);

            link.href = url;
            link.download = "student-attendance-week-of-" + weeklyData.weekKey + ".xlsx";
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(function () {
                URL.revokeObjectURL(url);
            }, 1000);
            saveStatus.textContent = "Weekly Excel file downloaded.";
        } catch (error) {
            saveStatus.textContent = "Could not create the Excel file: " + error.message;
        }
    }

    restoreSavedSheet();
    createHeader();
    for (var index = 1; index <= studentCount; index += 1) {
        gridBody.appendChild(createStudentRow(index));
    }
    renderGridColumns();

    document.querySelector(".grid").addEventListener("input", function (event) {
        if (event.target.classList.contains("extra-heading") ||
            event.target.classList.contains("extra-cell")) {
            saveSheetState();
        }
    });

    endDayButton.addEventListener("click", function () {
        if (isViewingPreviousDay) {
            renderActiveDay();
        }
        if (!hasSchedule || !currentScheduleState || !activeDay) {
            saveStatus.textContent = "The schedule must load before ending the day.";
            return;
        }

        if (activeDay === "Friday") {
            weekEndDialog.showModal();
            return;
        }

        var previousDay = activeDay;
        var previousWeekKey = activeWeekKey;
        var previousLegacyAttendanceAvailable = legacyAttendanceAvailable;
        var previousClosedDays = closedDays;
        var snapshot = captureDaySnapshot();
        closedDays = closedDays.filter(function (closedDay) {
            return closedDay.day !== snapshot.day || closedDay.weekKey !== snapshot.weekKey;
        });
        closedDays.push(snapshot);

        var nextDayIndex = (days.indexOf(activeDay) + 1) % days.length;
        activeDay = days[nextDayIndex];
        renderActiveDay();

        if (!saveSheetState()) {
            activeDay = previousDay;
            activeWeekKey = previousWeekKey;
            legacyAttendanceAvailable = previousLegacyAttendanceAvailable;
            closedDays = previousClosedDays;
            renderActiveDay();
            return;
        }

        saveStatus.textContent = snapshot.day + " attendance saved. " +
            activeDay + " is now open.";
    });

    previousDayButton.addEventListener("click", viewPreviousDay);

    downloadBeforeResetButton.addEventListener("click", function () {
        weekEndDialog.close();
        downloadWorkbook();
    });

    confirmWeekResetButton.addEventListener("click", function () {
        if (resetWeekAfterBackup()) {
            weekEndDialog.close();
        }
    });

    refreshButton.addEventListener("click", refreshSchedule);
    saveSheetButton.addEventListener("click", downloadWorkbook);

    refreshSchedule();
    window.setInterval(refreshSchedule, 15 * 60 * 1000);
}());
