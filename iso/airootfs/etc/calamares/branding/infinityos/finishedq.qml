/*
 * Infinity OS — страница «Готово» на штатном модуле finishedq.
 * Оформление как в демо; перезагрузка и выход — штатные функции.
 */
import io.calamares.core 1.0
import io.calamares.ui 1.0

import QtQuick 2.15
import QtQuick.Controls 2.15
import QtQuick.Layouts 1.3

Item {
    id: page

    readonly property color textMain: "#e9edf5"
    readonly property color textDim: "#a3afc2"
    readonly property color textMuted: "#6d7b90"
    readonly property color accent: "#7c6cf5"

    Rectangle {
        anchors.fill: parent
        color: "#080b11"
    }

    Column {
        anchors.centerIn: parent
        width: Math.min(parent.width - 120, 680)
        spacing: 0

        Rectangle {
            anchors.horizontalCenter: parent.horizontalCenter
            width: 64
            height: 64
            radius: 32
            color: config.failed ? "#2a1520" : "#12251f"
            border.width: 1
            border.color: config.failed ? "#5c2333" : "#1f5a49"

            Text {
                anchors.centerIn: parent
                text: config.failed ? "!" : "✓"
                color: config.failed ? "#f87171" : "#34d399"
                font.pixelSize: 28
                font.bold: true
            }
        }

        Text {
            anchors.horizontalCenter: parent.horizontalCenter
            topPadding: 20
            text: config.failed ? qsTr("Установка не завершена") : qsTr("Готово.")
            color: page.textMain
            font.pixelSize: 30
            font.weight: Font.DemiBold
        }

        Text {
            width: parent.width
            topPadding: 12
            horizontalAlignment: Text.AlignHCenter
            text: config.failed
                  ? config.failureMessage
                  : qsTr("Система %1 установлена на ваш компьютер.\nВы можете перезагрузиться в новую систему или продолжить работу в Live-окружении.")
                        .arg(Branding.string(Branding.VersionedName))
            color: page.textDim
            font.pixelSize: 12
            lineHeight: 1.35
            wrapMode: Text.WordWrap
        }

        Text {
            width: parent.width
            visible: config.failed && config.failureDetails !== ""
            topPadding: 10
            horizontalAlignment: Text.AlignHCenter
            text: config.failureDetails
            color: page.textMuted
            font.pixelSize: 9
            wrapMode: Text.WordWrap
        }

        CheckBox {
            id: restartCheck
            anchors.horizontalCenter: parent.horizontalCenter
            topPadding: 26
            visible: !config.failed
            checked: config.restartNowWanted
            onToggled: config.restartNowWanted = checked
            text: qsTr("Перезагрузить компьютер после закрытия")

            contentItem: Text {
                leftPadding: restartCheck.indicator.width + 10
                text: restartCheck.text
                color: page.textDim
                font.pixelSize: 11
                verticalAlignment: Text.AlignVCenter
            }

            indicator: Rectangle {
                x: 0
                y: (restartCheck.height - height) / 2
                width: 17
                height: 17
                radius: 5
                color: restartCheck.checked ? page.accent : "#121925"
                border.width: 1
                border.color: restartCheck.checked ? page.accent : "#3a465c"

                Text {
                    anchors.centerIn: parent
                    visible: restartCheck.checked
                    text: "✓"
                    color: "#ffffff"
                    font.pixelSize: 10
                    font.bold: true
                }
            }
        }

        // P0-6: короткая инструкция по Secure Boot — установщик его не
        // включает, но пользователь должен знать, как включить позже.
        Text {
            width: parent.width
            visible: !config.failed
            topPadding: 18
            horizontalAlignment: Text.AlignHCenter
            text: qsTr("Secure Boot выключен. Включить позже: sbctl create-keys, sbctl enroll-keys --microsoft, подписать загрузчик и ядро. Подробности — /etc/infinityos/secure-boot.txt.")
            color: page.textMuted
            font.pixelSize: 10
            lineHeight: 1.3
            wrapMode: Text.WordWrap
        }

        Text {
            anchors.horizontalCenter: parent.horizontalCenter
            visible: !config.failed
            topPadding: 14
            text: Branding.string(Branding.ShortVersionedName)
            color: "#4f5c70"
            font.pixelSize: 9
        }
    }
}
