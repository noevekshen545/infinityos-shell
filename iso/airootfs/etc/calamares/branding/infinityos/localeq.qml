/*
 * Infinity OS — страница «Язык и регион» на штатном модуле localeq.
 * Вёрстка повторяет демо: системные настройки, часовой пояс и предпросмотр.
 * Карта QtLocation не используется (пакета нет), данные берутся из
 * штатных моделей региона/зон Calamares.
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

    property string regionKey: ""
    property date now: new Date()
    property bool lcTouched: false

    function keyAt(m, i) {
        return m.data(m.index(i, 0), Qt.UserRole)
    }

    function keyIndex(m, k) {
        for (var i = 0; i < m.rowCount(); ++i) {
            if (m.data(m.index(i, 0), Qt.UserRole) === k)
                return i
        }
        return -1
    }

    function shortLocale(code) {
        return ("" + code).replace(".UTF-8", "").replace(".utf8", "")
    }

    Timer {
        interval: 1000
        running: true
        repeat: true
        onTriggered: page.now = new Date()
    }

    Component.onCompleted: {
        var region = config.currentLocation ? config.currentLocation.region : ""
        page.regionKey = region !== "" ? region : "Europe"
    }

    Connections {
        target: config
        function onCurrentLanguageCodeChanged() {
            if (!page.lcTouched && config.currentLanguageCode !== "")
                config.currentLCCode = config.currentLanguageCode
        }
    }

    onRegionKeyChanged: {
        config.regionalZonesModel.region = page.regionKey
    }

    function onActivate() {
        if (config.currentLocation && config.currentLocation.region !== ""
                && config.currentLocation.region !== page.regionKey) {
            page.regionKey = config.currentLocation.region
            var i = page.keyIndex(config.regionModel, page.regionKey)
            if (i >= 0)
                regionCombo.currentIndex = i
        }
    }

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
                text: qsTr("УСТАНОВКА · ШАГ 2")
                color: page.accent2
                font.pixelSize: 9
                font.weight: Font.DemiBold
                font.letterSpacing: 1.2
            }
        }

        Text {
            topPadding: 8
            text: qsTr("Язык и регион")
            color: page.textMain
            font.pixelSize: 26
            font.weight: Font.DemiBold
            font.letterSpacing: -0.4
        }

        Text {
            topPadding: 6
            text: qsTr("Выберите язык интерфейса, формат дат и часовой пояс.")
            color: page.textMuted
            font.pixelSize: 12
        }
    }

    /* ---------- содержимое ---------- */
    Row {
        id: content
        x: 34
        y: 122
        width: page.width - 68
        height: page.height - 244
        spacing: 12

        /* левая колонка */
        Column {
            id: leftColumn
            width: (content.width - 12) * 0.53
            spacing: 12

            /* системные настройки */
            Rectangle {
                width: parent.width
                height: 160
                radius: 14
                color: page.cardBg
                border.width: 1
                border.color: page.cardBorder

                Column {
                    anchors.fill: parent
                    anchors.margins: 18
                    spacing: 12

                    Text {
                        text: qsTr("СИСТЕМНЫЕ НАСТРОЙКИ")
                        color: page.textMuted
                        font.pixelSize: 8
                        font.weight: Font.DemiBold
                        font.letterSpacing: 1.1
                    }

                    Row {
                        width: parent.width
                        spacing: 12

                        Column {
                            width: (parent.width - 12) / 2
                            spacing: 5

                            Text {
                                text: qsTr("Язык системы")
                                color: page.textDim
                                font.pixelSize: 10
                            }

                            ComboBox {
                                id: languageCombo
                                width: parent.width
                                height: 38

                                model: config.supportedLocales
                                currentIndex: -1
                                onActivated: {
                                    config.currentLanguageCode = model[index]
                                    if (!page.lcTouched)
                                        config.currentLCCode = model[index]
                                }

                                Component.onCompleted: {
                                    var i = model.indexOf(config.currentLanguageCode)
                                    currentIndex = i >= 0 ? i : 0
                                }

                                Connections {
                                    target: config
                                    function onCurrentLanguageCodeChanged() {
                                        var i = languageCombo.model.indexOf(config.currentLanguageCode)
                                        if (i >= 0)
                                            languageCombo.currentIndex = i
                                    }
                                }

                                background: Rectangle {
                                    color: page.fieldBg
                                    radius: 9
                                    border.width: 1
                                    border.color: languageCombo.hovered ? "#3b3670" : page.fieldBorder
                                }

                                contentItem: Text {
                                    leftPadding: 12
                                    rightPadding: 30
                                    text: page.shortLocale(languageCombo.displayText)
                                    color: page.textMain
                                    font.pixelSize: 11
                                    verticalAlignment: Text.AlignVCenter
                                    elide: Text.ElideRight
                                }

                                indicator: Image {
                                    x: languageCombo.width - width - 11
                                    y: (languageCombo.height - height) / 2
                                    width: 11
                                    height: 11
                                    source: "chevron-down.png"
                                    sourceSize.width: 22
                                    sourceSize.height: 22
                                    smooth: true
                                }

                                popup: Popup {
                                    y: languageCombo.height + 4
                                    width: languageCombo.width
                                    padding: 4

                                    contentItem: ListView {
                                        clip: true
                                        implicitHeight: Math.min(contentHeight, 240)
                                        model: languageCombo.popup.visible ? languageCombo.delegateModel : null
                                        currentIndex: languageCombo.highlightedIndex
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
                                    width: languageCombo.width - 8
                                    height: 30
                                    highlighted: languageCombo.highlightedIndex === index

                                    contentItem: Text {
                                        text: page.shortLocale(modelData)
                                        color: page.textMain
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

                        Column {
                            width: (parent.width - 12) / 2
                            spacing: 5

                            Text {
                                text: qsTr("Формат чисел и дат")
                                color: page.textDim
                                font.pixelSize: 10
                            }

                            ComboBox {
                                id: lcCombo
                                width: parent.width
                                height: 38

                                model: config.supportedLocales
                                currentIndex: -1
                                onActivated: {
                                    page.lcTouched = true
                                    config.currentLCCode = model[index]
                                }

                                Component.onCompleted: {
                                    var code = config.currentLCCode !== "" ? config.currentLCCode
                                                                            : config.currentLanguageCode
                                    var i = model.indexOf(code)
                                    currentIndex = i >= 0 ? i : 0
                                }

                                Connections {
                                    target: config
                                    function onCurrentLCCodeChanged() {
                                        var i = lcCombo.model.indexOf(config.currentLCCode)
                                        if (i >= 0)
                                            lcCombo.currentIndex = i
                                    }
                                }

                                background: Rectangle {
                                    color: page.fieldBg
                                    radius: 9
                                    border.width: 1
                                    border.color: lcCombo.hovered ? "#3b3670" : page.fieldBorder
                                }

                                contentItem: Text {
                                    leftPadding: 12
                                    rightPadding: 30
                                    text: page.shortLocale(lcCombo.displayText)
                                    color: page.textMain
                                    font.pixelSize: 11
                                    verticalAlignment: Text.AlignVCenter
                                    elide: Text.ElideRight
                                }

                                indicator: Image {
                                    x: lcCombo.width - width - 11
                                    y: (lcCombo.height - height) / 2
                                    width: 11
                                    height: 11
                                    source: "chevron-down.png"
                                    sourceSize.width: 22
                                    sourceSize.height: 22
                                    smooth: true
                                }

                                popup: Popup {
                                    y: lcCombo.height + 4
                                    width: lcCombo.width
                                    padding: 4

                                    contentItem: ListView {
                                        clip: true
                                        implicitHeight: Math.min(contentHeight, 240)
                                        model: lcCombo.popup.visible ? lcCombo.delegateModel : null
                                        currentIndex: lcCombo.highlightedIndex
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
                                    width: lcCombo.width - 8
                                    height: 30
                                    highlighted: lcCombo.highlightedIndex === index

                                    contentItem: Text {
                                        text: page.shortLocale(modelData)
                                        color: page.textMain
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

                    Text {
                        width: parent.width
                        text: qsTr("Язык применяется к системе и приложениям Infinity OS. Формат влияет на запись чисел и дат.")
                        color: page.textMuted
                        font.pixelSize: 9
                        wrapMode: Text.WordWrap
                        lineHeight: 1.2
                    }
                }
            }

            /* регион и текущее время */
            Rectangle {
                width: parent.width
                height: content.height - 172
                radius: 14
                color: page.cardBg
                border.width: 1
                border.color: page.cardBorder

                Row {
                    anchors.fill: parent
                    anchors.margins: 18
                    spacing: 16

                    Column {
                        width: parent.width * 0.52
                        y: (parent.height - height) / 2
                        spacing: 8

                        Text {
                            text: qsTr("РЕГИОН")
                            color: page.textMuted
                            font.pixelSize: 8
                            font.weight: Font.DemiBold
                            font.letterSpacing: 1.1
                        }

                        ComboBox {
                            id: regionCombo
                            width: parent.width
                            height: 38

                            model: config.regionModel
                            textRole: "name"
                            currentIndex: -1

                            Component.onCompleted: {
                                var i = page.keyIndex(model, page.regionKey)
                                currentIndex = i >= 0 ? i : 0
                            }

                            onActivated: {
                                page.regionKey = page.keyAt(model, index)
                                var zi = page.keyIndex(config.regionalZonesModel, config.currentLocation ? config.currentLocation.zone : "")
                                if (zi < 0 && config.regionalZonesModel.rowCount() > 0)
                                    zi = 0
                                if (zi >= 0)
                                    config.setCurrentLocation(page.regionKey,
                                                              page.keyAt(config.regionalZonesModel, zi))
                            }

                            background: Rectangle {
                                color: page.fieldBg
                                radius: 9
                                border.width: 1
                                border.color: regionCombo.hovered ? "#3b3670" : page.fieldBorder
                            }

                            contentItem: Text {
                                leftPadding: 12
                                rightPadding: 30
                                text: regionCombo.displayText
                                color: page.textMain
                                font.pixelSize: 11
                                verticalAlignment: Text.AlignVCenter
                                elide: Text.ElideRight
                            }

                            indicator: Image {
                                x: regionCombo.width - width - 11
                                y: (regionCombo.height - height) / 2
                                width: 11
                                height: 11
                                source: "chevron-down.png"
                                sourceSize.width: 22
                                sourceSize.height: 22
                                smooth: true
                            }

                            popup: Popup {
                                y: regionCombo.height + 4
                                width: regionCombo.width
                                padding: 4

                                contentItem: ListView {
                                    clip: true
                                    implicitHeight: Math.min(contentHeight, 240)
                                    model: regionCombo.popup.visible ? regionCombo.delegateModel : null
                                    currentIndex: regionCombo.highlightedIndex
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
                                width: regionCombo.width - 8
                                height: 30
                                highlighted: regionCombo.highlightedIndex === index

                                contentItem: Text {
                                    text: model.name
                                    color: page.textMain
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

                        Text {
                            width: parent.width
                            text: config.currentTimezoneCode !== ""
                                  ? qsTr("Часовой пояс: %1").arg(config.currentTimezoneCode)
                                  : qsTr("Часовой пояс не выбран")
                            color: page.textMuted
                            font.pixelSize: 9
                            elide: Text.ElideRight
                        }
                    }

                    Rectangle {
                        width: 1
                        height: parent.height
                        color: page.cardBorder
                    }

                    Column {
                        width: parent.width * 0.48 - 33
                        y: (parent.height - height) / 2
                        spacing: 2

                        Text {
                            text: qsTr("МЕСТНОЕ ВРЕМЯ")
                            color: page.textMuted
                            font.pixelSize: 8
                            font.weight: Font.DemiBold
                            font.letterSpacing: 1.1
                        }

                        Text {
                            text: Qt.formatTime(page.now, "HH:mm:ss")
                            color: page.textMain
                            font.pixelSize: 30
                            font.weight: Font.DemiBold
                        }

                        Text {
                            text: Qt.formatDate(page.now, "dddd, d MMMM")
                            color: page.textDim
                            font.pixelSize: 10
                        }
                    }
                }
            }
        }

        /* правая колонка — список зон */
        Rectangle {
            width: content.width - leftColumn.width - 12
            height: content.height
            radius: 14
            color: page.cardBg
            border.width: 1
            border.color: page.cardBorder

            ColumnLayout {
                anchors.fill: parent
                anchors.margins: 18
                spacing: 8

                Text {
                    text: qsTr("ЧАСОВОЙ ПОЯС")
                    color: page.textMuted
                    font.pixelSize: 8
                    font.weight: Font.DemiBold
                    font.letterSpacing: 1.1
                }

                Text {
                    text: qsTr("Выберите город")
                    color: page.textMain
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }

                ListView {
                    id: zoneList
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    clip: true
                    spacing: 4
                    model: config.regionalZonesModel
                    boundsBehavior: Flickable.StopAtBounds
                    ScrollBar.vertical: ScrollBar { active: true }

                    delegate: Rectangle {
                        width: zoneList.width
                        height: 34
                        radius: 8
                        readonly property bool selected: config.currentLocation
                                                                 && config.currentLocation.zone === model.key
                        color: selected ? "#171530" : (zoneMouse.containsMouse ? "#151d29" : "transparent")
                        border.width: selected ? 1 : 0
                        border.color: "#34305f"

                        MouseArea {
                            id: zoneMouse
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: config.setCurrentLocation(page.regionKey, model.key)
                        }

                        RowLayout {
                            anchors.fill: parent
                            anchors.leftMargin: 10
                            anchors.rightMargin: 10
                            spacing: 8

                            Text {
                                text: "✓"
                                visible: parent.parent.selected
                                color: "#b9b2ff"
                                font.pixelSize: 9
                                font.bold: true
                            }

                            Text {
                                Layout.fillWidth: true
                                text: model.name
                                color: parent.parent.selected ? "#e9edf5" : page.textDim
                                font.pixelSize: 10
                                elide: Text.ElideRight
                            }

                            Text {
                                text: model.key
                                color: page.textMuted
                                font.pixelSize: 8
                                elide: Text.ElideRight
                            }
                        }
                    }
                }
            }
        }
    }

    /* ---------- предпросмотр форматов ---------- */
    Rectangle {
        x: 34
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 22
        width: page.width - 68
        height: 88
        radius: 14
        color: page.cardBg
        border.width: 1
        border.color: page.cardBorder

        Column {
            anchors.fill: parent
            anchors.margins: 16
            spacing: 8

            Text {
                text: qsTr("ПРЕДПРОСМОТР")
                color: page.textMuted
                font.pixelSize: 8
                font.weight: Font.DemiBold
                font.letterSpacing: 1.1
            }

            Row {
                width: parent.width
                spacing: 34

                Repeater {
                    model: [
                        { k: qsTr("ДАТА"), v: Qt.formatDate(page.now, "d MMMM yyyy") },
                        { k: qsTr("ВРЕМЯ"), v: Qt.formatTime(page.now, "HH:mm:ss") },
                        { k: qsTr("ЧИСЛО"), v: "1 234 567,89" }
                    ]
                    delegate: Column {
                        spacing: 2

                        Text {
                            text: modelData.k
                            color: page.textMuted
                            font.pixelSize: 8
                        }

                        Text {
                            text: modelData.v
                            color: page.textDim
                            font.pixelSize: 11
                        }
                    }
                }
            }
        }
    }
}
