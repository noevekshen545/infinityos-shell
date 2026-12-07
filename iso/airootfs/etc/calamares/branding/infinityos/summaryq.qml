/*
 * Infinity OS — страница «Проверка» на штатном модуле summaryq.
 * Сводка параметров карточками, как в демо. Данные остаются штатные.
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
    readonly property color cardBg: "#0f1622"
    readonly property color cardBorder: "#202a3a"

    Rectangle {
        anchors.fill: parent
        color: "#080b11"
    }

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
                text: qsTr("УСТАНОВКА · ШАГ 6")
                color: "#22d3ee"
                font.pixelSize: 9
                font.weight: Font.DemiBold
                font.letterSpacing: 1.2
            }
        }

        Text {
            topPadding: 8
            text: qsTr("Проверьте параметры")
            color: page.textMain
            font.pixelSize: 26
            font.weight: Font.DemiBold
            font.letterSpacing: -0.4
        }

        Text {
            topPadding: 6
            text: qsTr("Последний шаг перед установкой. Убедитесь, что всё выбрано верно.")
            color: page.textMuted
            font.pixelSize: 12
        }
    }

    ListView {
        id: summaryList
        x: 34
        y: 122
        width: parent.width - 68
        height: parent.height - 190
        spacing: 10
        clip: true
        model: config.summaryModel
        boundsBehavior: Flickable.StopAtBounds
        ScrollBar.vertical: ScrollBar { active: true }

        delegate: Rectangle {
            width: summaryList.width
            height: body.implicitHeight + 36
            radius: 14
            color: page.cardBg
            border.width: 1
            border.color: page.cardBorder

            ColumnLayout {
                id: body
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.top: parent.top
                anchors.margins: 18
                spacing: 6

                RowLayout {
                    Layout.fillWidth: true
                    spacing: 8

                    Rectangle {
                        width: 22
                        height: 22
                        radius: 7
                        color: "#171530"
                        border.width: 1
                        border.color: "#34305f"

                        Text {
                            anchors.centerIn: parent
                            text: "✓"
                            color: "#b9b2ff"
                            font.pixelSize: 10
                            font.bold: true
                        }
                    }

                    Text {
                        Layout.fillWidth: true
                        text: model.title
                        color: "#b9b2ff"
                        font.pixelSize: 11
                        font.weight: Font.DemiBold
                        elide: Text.ElideRight
                    }
                }

                Text {
                    Layout.fillWidth: true
                    text: model.message
                    color: page.textDim
                    font.pixelSize: 10
                    lineHeight: 1.25
                    wrapMode: Text.WordWrap
                }
            }
        }
    }

    Rectangle {
        x: 34
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 22
        width: parent.width - 68
        height: 44
        radius: 11
        color: "#121925"
        border.width: 1
        border.color: "#232d3d"

        RowLayout {
            anchors.fill: parent
            anchors.leftMargin: 14
            anchors.rightMargin: 14
            spacing: 10

            Text {
                text: "i"
                color: "#7c6cf5"
                font.pixelSize: 12
                font.bold: true
            }

            Text {
                Layout.fillWidth: true
                text: qsTr("После начала установки изменить эти параметры будет нельзя. Нажмите «Установить», чтобы продолжить.")
                color: page.textMuted
                font.pixelSize: 9
                elide: Text.ElideRight
            }
        }
    }
}
