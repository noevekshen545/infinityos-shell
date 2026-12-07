/*
 * Infinity OS — нижняя панель установщика.
 * Копия футера демо: счётчик шага, процент, прогресс-бар,
 * кнопки «Назад» и «Далее». Штатная логика Calamares сохранена.
 */
import io.calamares.ui 1.0
import io.calamares.core 1.0

import QtQuick 2.15
import QtQuick.Layouts 1.3

Rectangle {
    id: navigation
    height: 64
    implicitHeight: 64
    color: "#0c1118"

    property int totalSteps: Math.max(1, stepCounter.count)
    property int percent: Math.round(((ViewManager.currentStepIndex + 1) / totalSteps) * 100)
    property bool backHovered: false
    property bool nextHovered: false
    property bool quitHovered: false

    // На последнем шаге кнопка «Готово» становится главной.
    property bool atEnd: ViewManager.currentStepIndex >= navigation.totalSteps - 1

    // В подписях Qt может быть мнемоника «&Назад» — в QML она лишняя.
    function plainLabel(value) {
        return String(value).replace(/&/g, "")
    }

    // Невидимый счётчик шагов: Repeater знает их количество.
    Repeater {
        id: stepCounter
        model: ViewManager
        Item {
            width: 0
            height: 0
        }
    }

    gradient: Gradient {
        GradientStop { position: 0.0; color: "#0e141d" }
        GradientStop { position: 1.0; color: "#0b1018" }
    }

    Rectangle {
        anchors.top: parent.top
        width: parent.width
        height: 1
        color: "#1d2634"
    }

    RowLayout {
        anchors.fill: parent
        anchors.leftMargin: 26
        anchors.rightMargin: 22
        spacing: 10

        /* ---------- прогресс ---------- */
        Item {
            Layout.fillWidth: true
            Layout.maximumWidth: 340
            Layout.preferredHeight: 34
            Layout.alignment: Qt.AlignVCenter
            visible: ViewManager.backAndNextVisible && !navigation.atEnd

            Text {
                anchors.left: parent.left
                anchors.top: parent.top
                text: qsTr("Шаг %1 из %2").arg(ViewManager.currentStepIndex + 1).arg(navigation.totalSteps)
                color: "#6d7b90"
                font.pixelSize: 10
            }

            Text {
                anchors.right: parent.right
                anchors.top: parent.top
                text: navigation.percent + "%"
                color: "#c7d1e0"
                font.pixelSize: 10
                font.weight: Font.DemiBold
            }

            Rectangle {
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.bottom: parent.bottom
                height: 4
                radius: 2
                color: "#1a2230"

                Rectangle {
                    width: parent.width * navigation.percent / 100
                    height: parent.height
                    radius: parent.radius
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop { position: 0.0; color: "#8b5cf6" }
                        GradientStop { position: 1.0; color: "#22d3ee" }
                    }
                }
            }
        }

        Item {
            Layout.fillWidth: true
        }

        /* ---------- отмена / готово ---------- */
        Rectangle {
            visible: ViewManager.quitVisible
            Layout.preferredWidth: navigation.atEnd ? 118 : quitText.implicitWidth + 18
            Layout.preferredHeight: navigation.atEnd ? 38 : 32
            Layout.alignment: Qt.AlignVCenter
            radius: navigation.atEnd ? 11 : 8
            color: navigation.atEnd
                   ? (navigation.quitHovered ? "#8b7df7" : "#7c6cf5")
                   : (navigation.quitHovered && ViewManager.quitEnabled ? "#161e2c" : "transparent")
            opacity: ViewManager.quitEnabled ? 1 : 0.4

            Text {
                id: quitText
                anchors.centerIn: parent
                text: navigation.plainLabel(ViewManager.quitLabel)
                color: navigation.atEnd
                       ? "#ffffff"
                       : (navigation.quitHovered ? "#c7d1e0" : "#6d7b90")
                font.pixelSize: navigation.atEnd ? 11 : 10
                font.weight: navigation.atEnd ? Font.DemiBold : Font.Normal
            }

            MouseArea {
                anchors.fill: parent
                hoverEnabled: true
                enabled: ViewManager.quitEnabled
                cursorShape: Qt.PointingHandCursor
                onEntered: navigation.quitHovered = true
                onExited: navigation.quitHovered = false
                onClicked: ViewManager.quit()
            }
        }

        /* ---------- назад ---------- */
        Rectangle {
            id: backButton
            visible: ViewManager.backAndNextVisible && !navigation.atEnd
            Layout.preferredWidth: 104
            Layout.preferredHeight: 38
            Layout.alignment: Qt.AlignVCenter
            radius: 11
            color: navigation.backHovered && ViewManager.backEnabled ? "#161e2c" : "transparent"
            border.width: 1
            border.color: "#2a3446"
            opacity: ViewManager.backEnabled ? 1 : 0.4

            Row {
                anchors.centerIn: parent
                spacing: 7

                Image {
                    anchors.verticalCenter: parent.verticalCenter
                    width: 13
                    height: 13
                    source: "arrow-left.svg"
                    sourceSize.width: 26
                    sourceSize.height: 26
                    fillMode: Image.PreserveAspectFit
                    smooth: true
                }

                Text {
                    anchors.verticalCenter: parent.verticalCenter
                    text: navigation.plainLabel(ViewManager.backLabel)
                    color: "#c7d1e0"
                    font.pixelSize: 11
                    font.weight: Font.DemiBold
                }
            }

            MouseArea {
                anchors.fill: parent
                hoverEnabled: true
                enabled: ViewManager.backEnabled
                cursorShape: Qt.PointingHandCursor
                onEntered: navigation.backHovered = true
                onExited: navigation.backHovered = false
                onClicked: ViewManager.back()
            }
        }

        /* ---------- далее ---------- */
        Rectangle {
            id: nextButton
            visible: ViewManager.backAndNextVisible && !navigation.atEnd
            Layout.preferredWidth: 118
            Layout.preferredHeight: 38
            Layout.alignment: Qt.AlignVCenter
            radius: 11
            opacity: ViewManager.nextEnabled ? 1 : 0.45

            gradient: Gradient {
                orientation: Gradient.Horizontal
                GradientStop { position: 0.0; color: navigation.nextHovered ? "#9778fb" : "#8b5cf6" }
                GradientStop { position: 0.55; color: navigation.nextHovered ? "#7074f5" : "#6366f1" }
                GradientStop { position: 1.0; color: navigation.nextHovered ? "#3ed9f0" : "#22d3ee" }
            }

            Row {
                anchors.centerIn: parent
                spacing: 7

                Text {
                    anchors.verticalCenter: parent.verticalCenter
                    text: navigation.plainLabel(ViewManager.nextLabel)
                    color: "#ffffff"
                    font.pixelSize: 11
                    font.weight: Font.DemiBold
                }

                Image {
                    anchors.verticalCenter: parent.verticalCenter
                    width: 13
                    height: 13
                    source: "arrow-right.svg"
                    sourceSize.width: 26
                    sourceSize.height: 26
                    fillMode: Image.PreserveAspectFit
                    smooth: true
                }
            }

            MouseArea {
                anchors.fill: parent
                hoverEnabled: true
                enabled: ViewManager.nextEnabled
                cursorShape: Qt.PointingHandCursor
                onEntered: navigation.nextHovered = true
                onExited: navigation.nextHovered = false
                onClicked: ViewManager.next()
            }
        }
    }
}
