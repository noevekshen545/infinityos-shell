/*
 * Infinity OS — боковая панель установщика.
 * Копия сайдбара демо: логотип, шаги с иконками, подписями и номерами,
 * соединительная линия, подпись версии и кнопка «О программе».
 */
import io.calamares.ui 1.0
import io.calamares.core 1.0

import QtQuick 2.15
import QtQuick.Layouts 1.3

Rectangle {
    id: sidebar
    color: "#0a0e15"

    // Короткие названия шагов как в демо.
    property var stepTitles: [
        qsTr("Приветствие"),
        qsTr("Язык и регион"),
        qsTr("Клавиатура"),
        qsTr("Диск"),
        qsTr("Пользователь"),
        qsTr("Проверка"),
        qsTr("Установка"),
        qsTr("Готово")
    ]
    property var stepNotes: [
        qsTr("О системе"),
        qsTr("Локаль, время"),
        qsTr("Раскладка"),
        qsTr("Разметка"),
        qsTr("Учётная запись"),
        qsTr("Сводка"),
        qsTr("Идёт процесс"),
        qsTr("Перезагрузка")
    ]

    // Названия шагов приходят из Calamares по-русски или по-английски.
    // Сопоставляем их с номерами демо, чтобы подписи не «съезжали»,
    // если в конфигурации пропущен какой-то модуль.
    function stepNumber(label, index) {
        var key = String(label || "").toLowerCase()
        if (key.indexOf("привет") >= 0 || key.indexOf("welcome") >= 0) {
            return 1
        }
        if (key.indexOf("язык") >= 0 || key.indexOf("регион") >= 0
                || key.indexOf("locale") >= 0 || key.indexOf("location") >= 0) {
            return 2
        }
        if (key.indexOf("клавиат") >= 0 || key.indexOf("keyboard") >= 0) {
            return 3
        }
        if (key.indexOf("размет") >= 0 || key.indexOf("раздел") >= 0
                || key.indexOf("диск") >= 0 || key.indexOf("partition") >= 0) {
            return 4
        }
        if (key.indexOf("пользоват") >= 0 || key.indexOf("user") >= 0) {
            return 5
        }
        if (key.indexOf("сводк") >= 0 || key.indexOf("проверк") >= 0
                || key.indexOf("summary") >= 0) {
            return 6
        }
        if (key.indexOf("установ") >= 0 || key.indexOf("install") >= 0
                || key.indexOf("set up") >= 0) {
            return 7
        }
        if (key.indexOf("готов") >= 0 || key.indexOf("заверш") >= 0
                || key.indexOf("finish") >= 0 || key.indexOf("done") >= 0) {
            return 8
        }
        // Если название не распознано — порядковый номер шага.
        return Math.min(Math.max(index + 1, 1), 8)
    }

    function stepTitle(label, index) {
        return stepTitles[stepNumber(label, index) - 1]
    }
    function stepNote(label, index) {
        return stepNotes[stepNumber(label, index) - 1]
    }
    function stepIcon(n, state) {
        var suffix = state === "on" ? "-on" : (state === "done" ? "-done" : "")
        return "step-" + n + suffix + ".svg"
    }

    // Мягкое фиолетовое свечение сверху.
    Rectangle {
        width: parent.width
        height: 240
        gradient: Gradient {
            GradientStop { position: 0.0; color: "#161d31" }
            GradientStop { position: 1.0; color: "#0a0e15" }
        }
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.leftMargin: 10
        anchors.rightMargin: 10
        anchors.topMargin: 18
        anchors.bottomMargin: 12
        spacing: 0

        /* ---------- шапка ---------- */
        RowLayout {
            Layout.fillWidth: true
            Layout.leftMargin: 2
            spacing: 10

            Rectangle {
                Layout.preferredWidth: 38
                Layout.preferredHeight: 38
                radius: 12
                color: "#1a1830"
                border.width: 1
                border.color: "#34305f"

                Image {
                    anchors.centerIn: parent
                    source: "logo-mark.png"
                    sourceSize.width: 56
                    sourceSize.height: 30
                    width: 28
                    height: 15
                    fillMode: Image.PreserveAspectFit
                    smooth: true
                }
            }

            ColumnLayout {
                Layout.fillWidth: true
                spacing: 0

                Text {
                    text: Branding.string(Branding.ProductName)
                    color: "#e9edf5"
                    font.pixelSize: 14
                    font.weight: Font.Bold
                    elide: Text.ElideRight
                    Layout.fillWidth: true
                }

                Text {
                    text: qsTr("Установка системы")
                    color: "#6d7b90"
                    font.pixelSize: 9
                }
            }
        }

        Item {
            Layout.preferredHeight: 22
        }

        /* ---------- шаги ---------- */
        Repeater {
            id: stepsRepeater
            model: ViewManager

            Item {
                id: stepItem
                Layout.fillWidth: true
                Layout.preferredHeight: 47

                // Номер шага в демо-последовательности (1..8).
                property int stepNo: sidebar.stepNumber(display, index)

                // Соединительная линия между иконками.
                Rectangle {
                    visible: index < stepsRepeater.count - 1
                    x: 6 + 14
                    y: 38
                    width: 1
                    height: 20
                    color: "#222c3d"
                }

                // Подсветка текущего шага.
                Rectangle {
                    anchors.fill: parent
                    radius: 12
                    visible: index === ViewManager.currentStepIndex
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop { position: 0.0; color: "#1e1f3e" }
                        GradientStop { position: 1.0; color: "#0c1017" }
                    }
                }

                // Внешнее свечение иконки текущего шага.
                Rectangle {
                    x: 2
                    anchors.verticalCenter: parent.verticalCenter
                    width: 36
                    height: 36
                    radius: 12
                    visible: index === ViewManager.currentStepIndex
                    color: "#211f45"
                    opacity: 0.65
                }

                Rectangle {
                    id: iconBox
                    x: 6
                    anchors.verticalCenter: parent.verticalCenter
                    width: 28
                    height: 28
                    radius: 9
                    color: index === ViewManager.currentStepIndex
                           ? "transparent"
                           : (index < ViewManager.currentStepIndex ? "#12251f" : "#151c28")
                    border.width: 1
                    border.color: index === ViewManager.currentStepIndex
                                  ? "#3b3670"
                                  : (index < ViewManager.currentStepIndex ? "#1f5a49" : "#232d3d")

                    Rectangle {
                        anchors.fill: parent
                        radius: parent.radius
                        visible: index === ViewManager.currentStepIndex
                        gradient: Gradient {
                            GradientStop { position: 0.0; color: "#8b5cf6" }
                            GradientStop { position: 0.5; color: "#6366f1" }
                            GradientStop { position: 1.0; color: "#22d3ee" }
                        }
                    }

                    Image {
                        anchors.centerIn: parent
                        width: 15
                        height: 15
                        source: stepIcon(stepItem.stepNo, index === ViewManager.currentStepIndex
                                                ? "on"
                                                : (index < ViewManager.currentStepIndex ? "done" : ""))
                        sourceSize.width: 30
                        sourceSize.height: 30
                        fillMode: Image.PreserveAspectFit
                        smooth: true
                    }
                }

                Column {
                    x: 42
                    width: parent.width - 42 - 20
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 1

                    Text {
                        width: parent.width
                        text: stepTitle(display, index) !== "" ? stepTitle(display, index) : display
                        elide: Text.ElideRight
                        color: index === ViewManager.currentStepIndex
                               ? "#ffffff"
                               : (index < ViewManager.currentStepIndex ? "#a3afc2" : "#6d7b90")
                        font.pixelSize: 11
                        font.weight: index === ViewManager.currentStepIndex ? Font.DemiBold : Font.Normal
                    }

                    Text {
                        width: parent.width
                        visible: stepNote(display, index) !== ""
                        text: stepNote(display, index)
                        elide: Text.ElideRight
                        color: index === ViewManager.currentStepIndex ? "#a3afc2" : "#525f73"
                        font.pixelSize: 9
                    }
                }

                Text {
                    anchors.right: parent.right
                    anchors.rightMargin: 6
                    anchors.verticalCenter: parent.verticalCenter
                    text: stepItem.stepNo
                    color: index === ViewManager.currentStepIndex ? "#9d95c9" : "#525f73"
                    font.pixelSize: 9
                }
            }
        }

        Item {
            Layout.fillHeight: true
        }

        /* ---------- подвал ---------- */
        Rectangle {
            Layout.fillWidth: true
            Layout.preferredHeight: 1
            color: "#1d2634"
        }

        RowLayout {
            Layout.fillWidth: true
            Layout.topMargin: 12
            Layout.bottomMargin: 2
            spacing: 8

            Text {
                text: Branding.string(Branding.ShortVersionedName)
                color: "#5f6d82"
                font.pixelSize: 9
                elide: Text.ElideRight
                Layout.maximumWidth: 68
            }

            Item {
                Layout.fillWidth: true
            }

            Rectangle {
                Layout.preferredWidth: 46
                Layout.preferredHeight: 19
                radius: 10
                color: "#1a1830"
                border.width: 1
                border.color: "#2d2a4d"

                Text {
                    anchors.centerIn: parent
                    text: "LIVE"
                    color: "#b9b2ff"
                    font.pixelSize: 8
                    font.weight: Font.DemiBold
                    font.letterSpacing: 1
                }
            }

            Rectangle {
                Layout.preferredWidth: 20
                Layout.preferredHeight: 19
                radius: 10
                color: aboutMouse.containsMouse ? "#1c2534" : "transparent"

                Text {
                    anchors.centerIn: parent
                    text: "?"
                    color: aboutMouse.containsMouse ? "#e7ecf5" : "#6f7d92"
                    font.pixelSize: 9
                    font.bold: true
                }

                MouseArea {
                    id: aboutMouse
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: debug.about()
                }
            }
        }
    }
}
