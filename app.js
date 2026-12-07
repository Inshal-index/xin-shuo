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
    var removeRowButton = document.getElementById("remove-row");
    var removeColumnButton = document.getElementById("remove-column");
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
            var validState = state && state.version === 1 &&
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
                });

            if (!validState) {
                throw new Error("Saved sheet data has an invalid format.");
            }

            studentCount = state.studentCount;
            customColumns = state.customColumns;
            savedAttendance = state.attendance;
            savedExtraValues = state.extraValues;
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

        try {
            window.localStorage.setItem(storageKey, JSON.stringify({
                version: 1,
                studentCount: studentCount,
                customColumns: customColumns,
                attendance: savedAttendance,
                extraValues: savedExtraValues
            }));
            saveStatus.textContent = "Changes saved in this browser.";
        } catch (error) {
            saveStatus.textContent = "Could not save entries in this browser: " + error.message;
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
        select.className = "attendance-select";
        select.setAttribute("aria-label", label);
        select.dataset.status = value || "";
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

        select.value = value || "";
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
        removeRowButton.disabled = studentCount === 1;
        removeColumnButton.disabled = customColumns.length === 0;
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
                    var attendanceValue = entry.lectureValues[lecture.key];
                    if (!Object.prototype.hasOwnProperty.call(entry.lectureValues, lecture.key) &&
                        savedAttendance[rowIndex]) {
                        attendanceValue = savedAttendance[rowIndex][lecture.key];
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

    function currentTimeInChina() {
        return new Intl.DateTimeFormat("en-US", {
            timeZone: "Asia/Shanghai",
            hour: "numeric",
            minute: "2-digit"
        }).format(new Date());
    }

    function lecturesForToday(state, dayIndex, day) {
        var lectures = [];
        state.schedule.forEach(function (period, periodIndex) {
            period[dayIndex].forEach(function (lecture, lectureIndex) {
                if (lecture.course.trim() && isScheduledForWeek(lecture.weeks, state.week_number)) {
                    lectures.push({
                        key: state.week_number + "|" + day + "|" + periodIndex + "|" + lectureIndex + "|" + lecture.course,
                        time: lectureTimes[periodIndex],
                        course: lecture.course.trim()
                    });
                }
            });
        });
        return lectures;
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

            var day = currentDayInChina();
            var dayIndex = days.indexOf(day);
            var lectures = dayIndex < 0 ? [] : lecturesForToday(state, dayIndex, day);
            currentLectures = lectures;
            currentLectureMessage = "No lectures scheduled today.";
            renderGridColumns();
            hasSchedule = true;
            scheduleStatus.className = "success";
            scheduleStatus.textContent = dayIndex < 0
                ? day + " · Week " + state.week_number + " · No weekday lectures scheduled"
                : day + " · Week " + state.week_number + " · " + lectures.length +
                    (lectures.length === 1 ? " lecture" : " lectures") +
                    " · Updated " + currentTimeInChina();
        } catch (error) {
            scheduleStatus.className = "error";
            scheduleStatus.textContent = hasSchedule
                ? "Could not refresh the schedule; showing the last loaded data. " + error.message
                : "Schedule unavailable: " + error.message;
            if (!hasSchedule) {
                currentLectures = null;
                currentLectureMessage = "Schedule unavailable.";
                renderGridColumns();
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

    function buildWorkbookBytes() {
        var rows = [];
        var tableRows = document.querySelectorAll(".grid tr");
        Array.prototype.forEach.call(tableRows, function (row) {
            var values = [];
            var isHeader = row.parentElement === gridHeader;
            Array.prototype.forEach.call(row.cells, function (cell) {
                var select = cell.querySelector(".attendance-select");
                var value = select ? select.value : (cell.innerText || cell.textContent || "");
                var style = isHeader ? 1 : 3;
                if (!isHeader && cell.cellIndex === 0) {
                    style = 2;
                } else if (select) {
                    style = {
                        "Present": 4,
                        "Late": 5,
                        "Absent": 6,
                        "On leave": 7
                    }[value] || 3;
                }
                values.push({
                    value: value.replace(/\r\n/g, "\n").trim(),
                    style: style
                });
            });
            rows.push(values);
        });
        var filterRowCount = rows.length;
        rows.push([{ value: "", style: 0 }]);
        rows.push([{ value: "Attendance totals (by lecture entry)", style: 1 }]);
        attendanceSummaryOrder.forEach(function (status) {
            var style = {
                "Present": 4,
                "Late": 5,
                "Absent": 6,
                "On leave": 7
            }[status];
            rows.push([
                { value: status, style: style },
                { value: attendanceSummaryCounts[status].textContent, style: style }
            ]);
        });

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

    function downloadWorkbook() {
        saveStatus.textContent = "";
        try {
            var bytes = buildWorkbookBytes();
            var blob = new Blob([bytes], {
                type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            });
            var link = document.createElement("a");
            var dateParts = new Intl.DateTimeFormat("en-CA", {
                timeZone: "Asia/Shanghai",
                year: "numeric",
                month: "2-digit",
                day: "2-digit"
            }).format(new Date());
            var url = URL.createObjectURL(blob);

            link.href = url;
            link.download = "student-attendance-" + dateParts + ".xlsx";
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(function () {
                URL.revokeObjectURL(url);
            }, 1000);
            saveStatus.textContent = "Excel file downloaded.";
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

    document.getElementById("add-row").addEventListener("click", function () {
        studentCount += 1;
        gridBody.appendChild(createStudentRow(studentCount));
        renderGridColumns();
        saveSheetState();
    });

    removeRowButton.addEventListener("click", function () {
        if (studentCount <= 1) {
            return;
        }
        gridBody.deleteRow(-1);
        studentCount -= 1;
        updateDimensions();
        saveSheetState();
        updateAttendanceSummary();
    });

    document.getElementById("add-column").addEventListener("click", function () {
        customColumns.push("Column " + (gridHeader.rows[0].cells.length + 1));
        renderGridColumns();
        saveSheetState();
    });

    removeColumnButton.addEventListener("click", function () {
        if (customColumns.length === 0) {
            return;
        }
        customColumns.pop();
        renderGridColumns();
        saveSheetState();
    });

    refreshButton.addEventListener("click", refreshSchedule);
    document.getElementById("save-sheet").addEventListener("click", downloadWorkbook);

    refreshSchedule();
    window.setInterval(refreshSchedule, 15 * 60 * 1000);
}());
