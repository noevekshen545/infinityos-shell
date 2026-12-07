/*
 * Infinity OS — страница «Приветствие» на штатном модуле welcomeq.
 * Вёрстка повторяет демо: заголовок, hero-карточка, три преимущества,
 * выбор языка и предупреждения о требованиях.
 * Логика (проверки, смена языка) остаётся за Calamares.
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
    readonly property color accent: "#7c6cf5"
    readonly property color accent2: "#22d3ee"
    readonly property bool hasUnsatisfied: !config.requirementsModel.satisfiedMandatory

    Rectangle {
        anchors.fill: parent
        color: "#080b11"
    }

    /* ---------- заголовок страницы ---------- */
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
                color: page.accent2
                anchors.verticalCenter: parent.verticalCenter
            }

            Text {
                text: qsTr("УСТАНОВКА · ШАГ 1")
                color: page.accent2
                font.pixelSize: 9
                font.weight: Font.DemiBold
                font.letterSpacing: 1.2
            }
        }

        Text {
            topPadding: 8
            text: qsTr("Добро пожаловать в Infinity OS")
            color: page.textMain
            font.pixelSize: 26
            font.weight: Font.DemiBold
            font.letterSpacing: -0.4
        }

        Text {
            topPadding: 6
            text: qsTr("Познакомьтесь с системой — установка займёт пару минут.")
            color: page.textMuted
            font.pixelSize: 12
        }
    }

    /* ---------- содержимое ---------- */
    ColumnLayout {
        id: content
        x: 34
        y: 126
        width: parent.width - 68
        spacing: 12

        /* hero */
        Rectangle {
            Layout.fillWidth: true
            Layout.preferredHeight: 196
            radius: 16
            color: page.cardBg
            border.width: 1
            border.color: page.cardBorder

            Rectangle {
                anchors.fill: parent
                radius: parent.radius
                gradient: Gradient {
                    GradientStop { position: 0.0; color: "#161d33" }
                    GradientStop { position: 0.55; color: "#0f1622" }
                    GradientStop { position: 1.0; color: "#0c1119" }
                }
            }

            RowLayout {
                anchors.fill: parent
                anchors.margins: 24
                spacing: 22

                Rectangle {
                    Layout.preferredWidth: 88
                    Layout.preferredHeight: 88
                    Layout.alignment: Qt.AlignTop
                    radius: 24
                    color: "#171530"
                    border.width: 1
                    border.color: "#34305f"

                    Image {
                        anchors.centerIn: parent
                        source: "logo-mark.png"
                        sourceSize.width: 140
                        sourceSize.height: 76
                        width: 64
                        height: 35
                        fillMode: Image.PreserveAspectFit
                        smooth: true
                    }
                }

                ColumnLayout {
                    Layout.fillWidth: true
                    Layout.alignment: Qt.AlignTop
                    spacing: 0

                    RowLayout {
                        spacing: 6

                        Repeater {
                            model: [qsTr("Arch Linux"), qsTr("Domicile"), qsTr("Русский"), qsTr("Офлайн")]
                            delegate: Rectangle {
                                implicitWidth: chip.implicitWidth + 16
                                implicitHeight: 20
                                radius: 10
                                color: "#181f2e"
                                border.width: 1
                                border.color: "#263145"

                                Text {
                                    id: chip
                                    anchors.centerIn: parent
                                    text: modelData
                                    color: "#9aa8bd"
                                    font.pixelSize: 9
                                }
                            }
                        }

                        Item { Layout.fillWidth: true }
                    }

                    Text {
                        topPadding: 12
                        text: qsTr("Система, готовая из коробки")
                        color: "#ffffff"
                        font.pixelSize: 22
                        font.weight: Font.DemiBold
                    }

                    Text {
                        Layout.fillWidth: true
                        topPadding: 6
                        text: qsTr("Рабочая система в едином стиле: приложения, файловый менеджер и заметки уже внутри. Всё работает офлайн, без сетевых учётных записей.")
                        color: page.textDim
                        font.pixelSize: 11
                        wrapMode: Text.WordWrap
                        lineHeight: 1.25
                    }

                    Item { Layout.fillHeight: true }
                }
            }

            Row {
                anchors.left: parent.left
                anchors.bottom: parent.bottom
                anchors.leftMargin: 24
                anchors.bottomMargin: 16
                spacing: 34

                Repeater {
                    model: [
                        { n: "8", t: qsTr("приложений") },
                        { n: "2.9 ГБ", t: qsTr("размер образа") },
                        { n: "0", t: qsTr("сетевых профилей") },
                        { n: "~7 мин", t: qsTr("установка") }
                    ]
                    delegate: Column {
                        spacing: 1
                        Text {
                            text: modelData.n
                            color: "#ffffff"
                            font.pixelSize: 13
                            font.weight: Font.DemiBold
                        }
                        Text {
                            text: modelData.t
                            color: page.textMuted
                            font.pixelSize: 9
                        }
                    }
                }
            }
        }

        /* три преимущества */
        RowLayout {
            Layout.fillWidth: true
            spacing: 12

            Repeater {
                model: [
                    { t: qsTr("Всё для работы"), d: qsTr("Редактор, файлы, заметки, книги и Docker — в едином стиле."), icon: "step-6.svg" },
                    { t: qsTr("Приватность по умолчанию"), d: qsTr("Никаких облачных профилей. Данные остаются на устройстве."), icon: "step-8.svg" },
                    { t: qsTr("Быстро и офлайн"), d: qsTr("Система работает без интернета: приложения и правки — локально."), icon: "step-2.svg" }
                ]
                delegate: Rectangle {
                    Layout.fillWidth: true
                    Layout.preferredHeight: 96
                    radius: 14
                    color: page.cardBg
                    border.width: 1
                    border.color: page.cardBorder

                    ColumnLayout {
                        anchors.fill: parent
                        anchors.margins: 14
                        spacing: 4

                        RowLayout {
                            spacing: 8

                            Image {
                                source: modelData.icon
                                sourceSize.width: 34
                                sourceSize.height: 34
                                width: 17
                                height: 17
                                smooth: true
                            }

                            Text {
                                text: modelData.t
                                color: "#e9edf5"
                                font.pixelSize: 11
                                font.weight: Font.DemiBold
                            }
                        }

                        Text {
                            Layout.fillWidth: true
                            text: modelData.d
                            color: page.textMuted
                            font.pixelSize: 10
                            wrapMode: Text.WordWrap
                            lineHeight: 1.2
                        }
                    }
                }
            }
        }

        /* язык установки */
        Rectangle {
            Layout.fillWidth: true
            Layout.preferredHeight: 84
            radius: 14
            color: page.cardBg
            border.width: 1
            border.color: page.cardBorder

            RowLayout {
                anchors.fill: parent
                anchors.margins: 16
                spacing: 16

                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 2

                    Text {
                        text: qsTr("ЯЗЫК УСТАНОВКИ")
                        color: page.textMuted
                        font.pixelSize: 8
                        font.weight: Font.DemiBold
                        font.letterSpacing: 1.1
                    }

                    Text {
                        text: qsTr("Выберите язык интерфейса и системы")
                        color: page.textDim
                        font.pixelSize: 10
                    }
                }

                ComboBox {
                    id: langCombo
                    Layout.preferredWidth: 330
                    Layout.preferredHeight: 38

                    model: config.languagesModel
                    textRole: "label"
                    currentIndex: config.localeIndex
                    onActivated: config.localeIndex = index

                    background: Rectangle {
                        color: "#121925"
                        radius: 10
                        border.width: 1
                        border.color: langCombo.hovered ? "#3b3670" : "#232d3d"
                    }

                    contentItem: Text {
                        leftPadding: 12
                        rightPadding: 30
                        text: langCombo.displayText
                        color: "#e9edf5"
                        font.pixelSize: 11
                        verticalAlignment: Text.AlignVCenter
                        elide: Text.ElideRight
                    }

                    indicator: Image {
                        x: langCombo.width - width - 11
                        y: (langCombo.height - height) / 2
                        width: 11
                        height: 11
                        source: "chevron-down.png"
                        sourceSize.width: 22
                        sourceSize.height: 22
                        smooth: true
                    }

                    popup: Popup {
                        y: langCombo.height + 4
                        width: langCombo.width
                        padding: 4

                        contentItem: ListView {
                            clip: true
                            implicitHeight: contentHeight
                            model: langCombo.popup.visible ? langCombo.delegateModel : null
                            currentIndex: langCombo.highlightedIndex
                            ScrollIndicator.vertical: ScrollIndicator { }
                        }

                        background: Rectangle {
                            color: "#121925"
                            radius: 10
                            border.width: 1
                            border.color: "#2a3446"
                        }
                    }

                    delegate: ItemDelegate {
                        width: langCombo.width - 8
                        height: 30
                        highlighted: langCombo.highlightedIndex === index

                        contentItem: Text {
                            text: model.label
                            color: "#e9edf5"
                            font.pixelSize: 11
                            verticalAlignment: Text.AlignVCenter
                            elide: Text.ElideRight
                        }

                        background: Rectangle {
                            color: highlighted ? "#1c2534" : "transparent"
                            radius: 7
                        }
                    }
                }
            }
        }

        /* предупреждение о требованиях */
        Rectangle {
            Layout.fillWidth: true
            Layout.preferredHeight: visible ? 64 : 0
            visible: page.hasUnsatisfied
            radius: 12
            color: "#2a1520"
            border.width: 1
            border.color: "#5c2333"

            RowLayout {
                anchors.fill: parent
                anchors.margins: 14
                spacing: 12

                Text {
                    text: "!"
                    color: "#f87171"
                    font.pixelSize: 18
                    font.bold: true
                }

                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 2

                    Text {
                        text: qsTr("Компьютер не соответствует требованиям")
                        color: "#f87171"
                        font.pixelSize: 11
                        font.weight: Font.DemiBold
                    }

                    Text {
                        Layout.fillWidth: true
                        text: qsTr("Установка не может быть продолжена. Проверьте разделы и доступную память.")
                        color: "#c98c9a"
                        font.pixelSize: 10
                        wrapMode: Text.WordWrap
                    }
                }
            }
        }

        Item { Layout.fillHeight: true }
    }
}
