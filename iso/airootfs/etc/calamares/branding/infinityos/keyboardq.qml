/*
 * Infinity OS — страница «Клавиатура» на штатном модуле keyboardq.
 * Слева выбор раскладки и варианта, справа проверка ввода с живым
 * предпросмотром штатной клавиатуры Calamares (qrc:/data/Keyboard.qml).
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
    readonly property color fieldBg: "#121925"
    readonly property color fieldBorder: "#232d3d"
    readonly property color accent: "#7c6cf5"
    readonly property color accent2: "#22d3ee"

    property string layoutLabel: ""

    property var langXml: ["de", "en", "es", "fr", "ru"]
    property var arXml: ["Arabic"]
    property var ruXml: ["Azerba", "Belaru", "Kazakh", "Kyrgyz", "Mongol",
        "Russia", "Tajik", "Ukrain"]
    property var frXml: ["Bambar", "Belgia", "French", "Wolof"]
    property var enXml: ["Bikol", "Chines", "Englis", "Irish", "Lithua", "Maori"]
    property var esXml: ["Spanis"]
    property var deXml: ["German"]
    property var ptXml: ["Portug"]
    property var scanXml: ["Danish", "Finnis", "Norweg", "Swedis"]
    property var afganiXml: ["Afghan"]
    property var genericXml: ["Armeni", "Bulgar", "Dutch", "Estoni", "Icelan",
        "Indone", "Italia", "Latvia", "Maltes", "Moldav", "Romani", "Swahil", "Turkis"]
    property var genericQzXml: ["Albani", "Bosnia", "Croati", "Czech", "Hungar",
        "Luxemb", "Monten", "Polish", "Serbia", "Sloven", "Slovak"]

    function xmlFor(label) {
        var key = ("" + label).substring(0, 6)
        return langXml.includes(key) ? (key + ".xml") :
               afganiXml.includes(key) ? "afgani.xml" :
               scanXml.includes(key) ? "scan.xml" :
               genericXml.includes(key) ? "generic.xml" :
               genericQzXml.includes(key) ? "generic_qz.xml" :
               arXml.includes(key) ? "ar.xml" :
               deXml.includes(key) ? "de.xml" :
               enXml.includes(key) ? "en.xml" :
               esXml.includes(key) ? "es.xml" :
               frXml.includes(key) ? "fr.xml" :
               ptXml.includes(key) ? "pt.xml" :
               ruXml.includes(key) ? "ru.xml" : "empty.xml"
    }

    function syncLayout() {
        var m = config.keyboardLayoutsModel
        layoutLabel = m.data(m.index(m.currentIndex, 0), Qt.DisplayRole) || ""
        applyKeyboard()
    }

    function applyKeyboard() {
        if (!kbLoader.item)
            return
        kbLoader.item.width = kbLoader.width
        kbLoader.item.height = kbLoader.height
        kbLoader.item.source = "qrc:/data/" + page.xmlFor(page.layoutLabel)
        kbLoader.item.target = testField
        kbLoader.item.rows = 4
        kbLoader.item.columns = 10
        kbLoader.item.backgroundColor = "transparent"
        kbLoader.item.keyColor = Qt.rgba(1, 1, 1, 0.055)
        kbLoader.item.keyPressedColor = Qt.rgba(124 / 255, 108 / 255, 245 / 255, 0.30)
        kbLoader.item.keyPressedColorOpacity = 1
        kbLoader.item.keyBounds = 2
        kbLoader.item.mainFontColor = "#cdd6e5"
        kbLoader.item.mainFontSize = 14
        kbLoader.item.keyImageLeft = ""
        kbLoader.item.keyImageRight = ""
        kbLoader.item.keyImageCenter = ""
        kbLoader.item.secondaryLabelsVisible = false
    }

    Component.onCompleted: syncLayout()
    onLayoutLabelChanged: applyKeyboard()

    function onActivate() {
        if (config.keyboardLayoutsModel.currentIndex >= 0) {
            layoutsList.currentIndex = config.keyboardLayoutsModel.currentIndex
            layoutsList.positionViewAtIndex(layoutsList.currentIndex, ListView.Center)
        }
        if (config.keyboardVariantsModel.currentIndex >= 0) {
            variantsList.currentIndex = config.keyboardVariantsModel.currentIndex
            variantsList.positionViewAtIndex(variantsList.currentIndex, ListView.Center)
        }
        syncLayout()
    }

    Connections {
        target: config.keyboardLayoutsModel
        function onCurrentIndexChanged() {
            layoutsList.currentIndex = config.keyboardLayoutsModel.currentIndex
            layoutsList.positionViewAtIndex(layoutsList.currentIndex, ListView.Center)
            page.syncLayout()
        }
    }

    Connections {
        target: config.keyboardVariantsModel
        function onCurrentIndexChanged() {
            variantsList.currentIndex = config.keyboardVariantsModel.currentIndex
            variantsList.positionViewAtIndex(variantsList.currentIndex, ListView.Center)
        }
    }

    Rectangle {
        anchors.fill: parent
        color: "#080b11"
    }

    /* ---------- заголовок ---------- */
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
                text: qsTr("УСТАНОВКА · ШАГ 3")
                color: page.accent2
                font.pixelSize: 9
                font.weight: Font.DemiBold
                font.letterSpacing: 1.2
            }
        }

        Text {
            topPadding: 8
            text: qsTr("Раскладка клавиатуры")
            color: page.textMain
            font.pixelSize: 26
            font.weight: Font.DemiBold
            font.letterSpacing: -0.4
        }

        Text {
            topPadding: 6
            text: qsTr("Проверьте ввод и выберите удобную раскладку.")
            color: page.textMuted
            font.pixelSize: 12
        }
    }

    /* ---------- содержимое ---------- */
    RowLayout {
        x: 34
        y: 122
        width: parent.width - 68
        height: parent.height - 144
        spacing: 12

        /* выбор раскладки */
        Rectangle {
            Layout.fillHeight: true
            Layout.preferredWidth: parent.width * 0.46
            radius: 14
            color: page.cardBg
            border.width: 1
            border.color: page.cardBorder

            ColumnLayout {
                anchors.fill: parent
                anchors.margins: 18
                spacing: 8

                Text {
                    text: qsTr("РАСКЛАДКА")
                    color: page.textMuted
                    font.pixelSize: 8
                    font.weight: Font.DemiBold
                    font.letterSpacing: 1.1
                }

                Text {
                    text: qsTr("Основная раскладка")
                    color: page.textMain
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }

                ListView {
                    id: layoutsList
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    Layout.preferredHeight: 150
                    Layout.minimumHeight: 110
                    clip: true
                    spacing: 3
                    model: config.keyboardLayoutsModel
                    currentIndex: config.keyboardLayoutsModel.currentIndex
                    boundsBehavior: Flickable.StopAtBounds
                    ScrollBar.vertical: ScrollBar { active: true }
                    Component.onCompleted: positionViewAtIndex(currentIndex, ListView.Center)
                    onCurrentItemChanged: if (currentIndex >= 0) positionViewAtIndex(currentIndex, ListView.Center)

                    delegate: Rectangle {
                        width: layoutsList.width
                        height: 32
                        radius: 8
                        readonly property bool current: config.keyboardLayoutsModel.currentIndex === index
                        color: current ? "#221f42" : (hover.hovered ? "#151d29" : "transparent")
                        border.width: 1
                        border.color: current ? "#3b3670" : (hover.hovered ? "#1e2837" : "transparent")

                        Rectangle {
                            width: 5
                            height: 5
                            radius: 3
                            anchors.left: parent.left
                            anchors.leftMargin: 12
                            anchors.verticalCenter: parent.verticalCenter
                            color: parent.current ? page.accent : "#2b3648"
                        }

                        MouseArea {
                            id: hover
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: {
                                config.keyboardLayoutsModel.currentIndex = index
                                page.layoutLabel = model.label
                            }
                        }

                        Text {
                            anchors.left: parent.left
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            anchors.leftMargin: 27
                            anchors.rightMargin: 10
                            text: model.label
                            color: parent.current ? "#e9edf5" : page.textDim
                            font.pixelSize: 10
                            elide: Text.ElideRight
                        }
                    }
                }

                Text {
                    text: qsTr("Вариант")
                    color: page.textMain
                    font.pixelSize: 11
                    font.weight: Font.DemiBold
                }

                ListView {
                    id: variantsList
                    Layout.fillWidth: true
                    Layout.preferredHeight: 104
                    Layout.minimumHeight: 72
                    clip: true
                    spacing: 3
                    model: config.keyboardVariantsModel
                    currentIndex: config.keyboardVariantsModel.currentIndex
                    boundsBehavior: Flickable.StopAtBounds
                    ScrollBar.vertical: ScrollBar { active: true }
                    Component.onCompleted: positionViewAtIndex(currentIndex, ListView.Center)
                    onCurrentItemChanged: if (currentIndex >= 0) positionViewAtIndex(currentIndex, ListView.Center)

                    delegate: Rectangle {
                        width: variantsList.width
                        height: 30
                        radius: 8
                        readonly property bool current: config.keyboardVariantsModel.currentIndex === index
                        color: current ? "#221f42" : (variantMouse.hovered ? "#151d29" : "transparent")
                        border.width: 1
                        border.color: current ? "#3b3670" : (variantMouse.hovered ? "#1e2837" : "transparent")

                        Rectangle {
                            width: 5
                            height: 5
                            radius: 3
                            anchors.left: parent.left
                            anchors.leftMargin: 12
                            anchors.verticalCenter: parent.verticalCenter
                            color: parent.current ? page.accent : "#2b3648"
                        }

                        MouseArea {
                            id: variantMouse
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: config.keyboardVariantsModel.currentIndex = index
                        }

                        Text {
                            anchors.left: parent.left
                            anchors.right: parent.right
                            anchors.verticalCenter: parent.verticalCenter
                            anchors.leftMargin: 27
                            anchors.rightMargin: 10
                            text: model.label
                            color: parent.current ? "#e9edf5" : page.textDim
                            font.pixelSize: 10
                            elide: Text.ElideRight
                        }
                    }
                }

                /* физическая модель клавиатуры */
                ComboBox {
                    id: modelCombo
                    Layout.fillWidth: true
                    Layout.preferredHeight: 36
                    Layout.topMargin: 2

                    model: config.keyboardModelsModel
                    textRole: "label"
                    currentIndex: -1
                    onActivated: config.keyboardModelsModel.currentIndex = index

                    Component.onCompleted: currentIndex = config.keyboardModelsModel.currentIndex

                    Connections {
                        target: config.keyboardModelsModel
                        function onCurrentIndexChanged() {
                            modelCombo.currentIndex = config.keyboardModelsModel.currentIndex
                        }
                    }

                    background: Rectangle {
                        color: page.fieldBg
                        radius: 9
                        border.width: 1
                        border.color: modelCombo.hovered ? "#3b3670" : page.fieldBorder
                    }

                    contentItem: Text {
                        leftPadding: 12
                        rightPadding: 30
                        text: qsTr("Модель: ") + modelCombo.displayText
                        color: page.textDim
                        font.pixelSize: 10
                        verticalAlignment: Text.AlignVCenter
                        elide: Text.ElideRight
                    }

                    indicator: Image {
                        x: modelCombo.width - width - 11
                        y: (modelCombo.height - height) / 2
                        width: 11
                        height: 11
                        source: "chevron-down.png"
                        sourceSize.width: 22
                        sourceSize.height: 22
                        smooth: true
                    }

                    popup: Popup {
                        y: modelCombo.height + 4
                        width: modelCombo.width
                        padding: 4

                        contentItem: ListView {
                            clip: true
                            implicitHeight: Math.min(contentHeight, 220)
                            model: modelCombo.popup.visible ? modelCombo.delegateModel : null
                            currentIndex: modelCombo.highlightedIndex
                            ScrollIndicator.vertical: ScrollIndicator { }
                        }

                        background: Rectangle {
                            color: page.fieldBg
                            radius: 9
                            border.width: 1
                            border.color: "#2a3446"
                        }
                    }

                    delegate: ItemDelegate {
                        width: modelCombo.width - 8
                        height: 30
                        highlighted: modelCombo.highlightedIndex === index

                        contentItem: Text {
                            text: model.label
                            color: page.textMain
                            font.pixelSize: 10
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

        /* проверка ввода */
        Rectangle {
            Layout.fillHeight: true
            Layout.fillWidth: true
            radius: 14
            color: page.cardBg
            border.width: 1
            border.color: page.cardBorder

            ColumnLayout {
                anchors.fill: parent
                anchors.margins: 18
                spacing: 10

                Text {
                    text: qsTr("ПРОВЕРКА")
                    color: page.textMuted
                    font.pixelSize: 8
                    font.weight: Font.DemiBold
                    font.letterSpacing: 1.1
                }

                Text {
                    text: qsTr("Наберите что-нибудь")
                    color: page.textMain
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }

                TextField {
                    id: testField
                    Layout.fillWidth: true
                    Layout.preferredHeight: 38
                    placeholderText: qsTr("Проверьте клавиатуру…")
                    color: page.textMain
                    placeholderTextColor: "#525f73"
                    selectionColor: "#3a2f6e"
                    selectedTextColor: "#ffffff"
                    font.pixelSize: 11
                    leftPadding: 12
                    rightPadding: 12

                    background: Rectangle {
                        radius: 9
                        color: page.fieldBg
                        border.width: 1
                        border.color: testField.activeFocus ? page.accent : page.fieldBorder
                    }
                }

                Item {
                    Layout.fillWidth: true
                    Layout.preferredHeight: 200
                    Layout.minimumHeight: 200
                    Layout.topMargin: 2

                    Rectangle {
                        anchors.fill: parent
                        radius: 11
                        color: "#0b111b"
                        border.width: 1
                        border.color: "#1b2433"
                    }

                    Loader {
                        id: kbLoader
                        anchors.fill: parent
                        anchors.margins: 12
                        source: "kbd/Keyboard.qml"

                        onLoaded: page.applyKeyboard()
                    }
                }

                Text {
                    Layout.fillWidth: true
                    text: qsTr("Переключение раскладки: Super + Space. Поддерживается ввод в этом поле.")
                    color: page.textMuted
                    font.pixelSize: 9
                    wrapMode: Text.WordWrap
                }

                /* подсказки по клавишам */
                Rectangle {
                    Layout.fillWidth: true
                    Layout.preferredHeight: 132
                    Layout.topMargin: 4
                    radius: 11
                    color: "#0c131e"
                    border.width: 1
                    border.color: "#1a2331"

                    ColumnLayout {
                        anchors.fill: parent
                        anchors.margins: 14
                        spacing: 9

                        Text {
                            text: qsTr("ПОДСКАЗКИ")
                            color: page.textMuted
                            font.pixelSize: 8
                            font.weight: Font.DemiBold
                            font.letterSpacing: 1.1
                        }

                        Repeater {
                            model: [
                                { "keys": "Super + Space", "what": qsTr("переключение раскладки") },
                                { "keys": "Shift", "what": qsTr("верхний регистр") },
                                { "keys": "AltGr", "what": qsTr("дополнительные символы") }
                            ]

                            RowLayout {
                                Layout.fillWidth: true
                                spacing: 10

                                Rectangle {
                                    implicitWidth: hintKey.implicitWidth + 16
                                    implicitHeight: 22
                                    radius: 5
                                    color: "#12ffffff"
                                    border.width: 1
                                    border.color: "#1bffffff"

                                    Text {
                                        id: hintKey
                                        anchors.centerIn: parent
                                        text: modelData.keys
                                        color: "#c6d0df"
                                        font.pixelSize: 9
                                    }
                                }

                                Text {
                                    Layout.fillWidth: true
                                    text: modelData.what
                                    color: page.textMuted
                                    font.pixelSize: 9
                                    elide: Text.ElideRight
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
