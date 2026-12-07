/*
 * Infinity OS — заставка на время установки.
 * Тёмный фон, логотип, мягкая пульсация и подсказки.
 */
import io.calamares.ui 1.0

import QtQuick 2.15
import QtQuick.Layouts 1.3

Item {
    id: slideshow

    Rectangle {
        anchors.fill: parent
        color: "#0b0f16"

        gradient: Gradient {
            GradientStop { position: 0.0; color: "#10162a" }
            GradientStop { position: 0.55; color: "#0b0f16" }
            GradientStop { position: 1.0; color: "#080c12" }
        }
    }

    /* ---------- заголовок страницы, как в демо ---------- */
    Column {
        x: 34
        y: 24
        spacing: 0

        Row {
            spacing: 7

            Rectangle {
                width: 5
                height: 5
                radius: 3
                color: "#22d3ee"
                anchors.verticalCenter: parent.verticalCenter
            }

            Text {
                text: qsTr("УСТАНОВКА · ШАГ 7")
                color: "#22d3ee"
                font.pixelSize: 9
                font.weight: Font.DemiBold
                font.letterSpacing: 1.2
            }
        }

        Text {
            topPadding: 8
            text: qsTr("Установка Infinity OS")
            color: "#ffffff"
            font.pixelSize: 26
            font.weight: Font.DemiBold
            font.letterSpacing: -0.4
        }

        Text {
            topPadding: 6
            text: qsTr("Идёт процесс. Не закрывайте установщик до завершения.")
            color: "#6d7b90"
            font.pixelSize: 12
        }
    }

    // Мягкое радиальное свечение за логотипом (PNG с альфой).
    Image {
        width: 560
        height: 560
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.verticalCenter: parent.verticalCenter
        anchors.verticalCenterOffset: -105
        source: "glow.png"
        sourceSize.width: 560
        sourceSize.height: 560
        fillMode: Image.PreserveAspectFit
        smooth: true
        opacity: 0.22

        SequentialAnimation on opacity {
            loops: Animation.Infinite
            NumberAnimation { to: 0.34; duration: 2600; easing.type: Easing.InOutSine }
            NumberAnimation { to: 0.18; duration: 2600; easing.type: Easing.InOutSine }
        }
    }

    ColumnLayout {
        anchors.centerIn: parent
        width: Math.min(parent.width - 120, 620)
        spacing: 0

        Image {
            id: logo
            Layout.alignment: Qt.AlignHCenter
            Layout.preferredWidth: 132
            Layout.preferredHeight: 71
            source: "logo-mark.png"
            sourceSize.width: 264
            sourceSize.height: 142
            fillMode: Image.PreserveAspectFit
            smooth: true
        }

        Text {
            Layout.alignment: Qt.AlignHCenter
            Layout.topMargin: 22
            text: Branding.string(Branding.ProductName)
            color: "#ffffff"
            font.pixelSize: 30
            font.weight: Font.DemiBold
        }

        Text {
            Layout.alignment: Qt.AlignHCenter
            Layout.topMargin: 7
            text: qsTr("Установка системы — это займёт несколько минут")
            color: "#8b98ab"
            font.pixelSize: 12
        }

        Item {
            Layout.preferredHeight: 30
        }

        Rectangle {
            Layout.fillWidth: true
            Layout.preferredHeight: 4
            radius: 2
            color: "#1a2230"
            clip: true

            Rectangle {
                id: runner
                width: parent.width * 0.34
                height: parent.height
                radius: 2
                gradient: Gradient {
                    GradientStop { position: 0.0; color: "#8b5cf6" }
                    GradientStop { position: 0.55; color: "#6366f1" }
                    GradientStop { position: 1.0; color: "#22d3ee" }
                }
                x: -width

                SequentialAnimation on x {
                    loops: Animation.Infinite
                    NumberAnimation {
                        from: -runner.width
                        to: slideshow.width
                        duration: 1700
                        easing.type: Easing.InOutSine
                    }
                }
            }
        }

        Rectangle {
            Layout.fillWidth: true
            Layout.topMargin: 26
            Layout.preferredHeight: tipColumn.implicitHeight + 28
            radius: 12
            color: "#111824"
            border.width: 1
            border.color: "#1e2838"

            ColumnLayout {
                id: tipColumn
                anchors.fill: parent
                anchors.margins: 14
                spacing: 4

                Text {
                    text: qsTr("ПОЛЕЗНО ЗНАТЬ")
                    color: "#7c6cf5"
                    font.pixelSize: 8
                    font.bold: true
                    font.letterSpacing: 1.4
                }

                Text {
                    id: tipText
                    Layout.fillWidth: true
                    text: qsTr("Все приложения Infinity OS в едином стиле и работают офлайн.")
                    color: "#c3cddd"
                    font.pixelSize: 11
                    wrapMode: Text.WordWrap
                }
            }
        }

        Text {
            Layout.alignment: Qt.AlignHCenter
            Layout.topMargin: 22
            text: Branding.string(Branding.ShortVersionedName)
            color: "#4f5c70"
            font.pixelSize: 9
        }
    }

    property int tipIndex: 0
    property var tips: [
        qsTr("Все приложения Infinity OS в едином стиле и работают офлайн."),
        qsTr("Файловый менеджер, заметки и книги доступны сразу после установки."),
        qsTr("Никаких сетевых учётных записей: система работает без интернета."),
        qsTr("Ваши данные остаются на этом устройстве."),
        qsTr("После установки мастер знакомства покажет док и настройки.")
    ]

    Timer {
        interval: 4200
        running: true
        repeat: true
        onTriggered: {
            slideshow.tipIndex = (slideshow.tipIndex + 1) % slideshow.tips.length
            tipText.text = slideshow.tips[slideshow.tipIndex]
        }
    }
}
