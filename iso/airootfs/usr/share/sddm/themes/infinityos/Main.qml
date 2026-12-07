// ============================================================
//  Infinity OS — SDDM QML theme
//  1280x720 design, scaled to the screen. Only stock QML
//  primitives; no C++ modules, no live blur.
// ============================================================

import QtQuick 2.15
import QtQuick.Layouts 1.15
import QtQuick.Window 2.15

Rectangle {
    id: root
    anchors.fill: parent
    color: "#05070c"

    FontLoader { id: interFont; source: "InterVariable.ttf" }
    readonly property string fontFamily: interFont.status === FontLoader.Ready ? interFont.name : "sans-serif"

    readonly property color text1: "#eef2f8"
    readonly property color text2: "#b7c3d4"
    readonly property color text3: "#7e8ca1"
    readonly property color accent: "#7c6cf5"
    readonly property color accentLight: "#a9b6ff"

    property bool passwordVisible: false

    readonly property string userName: {
        if (typeof userModel !== "undefined" && userModel.lastUser)
            return String(userModel.lastUser);
        return "infinity";
    }

    readonly property bool capsOn: typeof keyboard !== "undefined" ? !!keyboard.capsLock : false
    readonly property string layoutName: (typeof keyboard !== "undefined" && keyboard.layout)
        ? String(keyboard.layout).toUpperCase() : "RU"

    readonly property int sessionCount: sessionRepeater.count
    readonly property int currentSession: (typeof sessionModel !== "undefined" && sessionModel.lastIndex >= 0)
        ? sessionModel.lastIndex : 0

    // ---- background ------------------------------------------------
    Image {
        anchors.fill: parent
        source: "background.png"
        fillMode: Image.PreserveAspectCrop
        smooth: true
        asynchronous: false
    }

    // ---- session names from SDDM ----------------------------------
    Repeater {
        id: sessionRepeater
        model: sessionModel
        delegate: Item {
            visible: false
            width: 0
            height: 0
            property string sname: (typeof model.name !== "undefined" && model.name) ? model.name : ""
        }
    }

    function sessionNameAt(i) {
        if (sessionCount > 0 && i < sessionCount) {
            var item = sessionRepeater.itemAt(i);
            if (item && item.sname)
                return item.sname;
        }
        return "Domicile (Wayland)";
    }

    function cycleSession() {
        if (sessionCount <= 0)
            return;
        var next = (currentSession + 1) % sessionCount;
        sessionModel.lastIndex = next;
    }

    function doLogin() {
        if (passwordField.text.length === 0)
            return;
        errorText.text = "";
        sddm.login(root.userName, passwordField.text, root.currentSession);
    }

    function updateClock() {
        var d = new Date();
        clockText.text = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
        var months = ["января", "февраля", "марта", "апреля", "мая", "июня",
                      "июля", "августа", "сентября", "октября", "ноября", "декабря"];
        dateText.text = d.getDate() + " " + months[d.getMonth()] + " " + d.getFullYear();
    }

    Timer {
        interval: 1000
        running: true
        repeat: true
        onTriggered: root.updateClock()
    }

    Component.onCompleted: {
        root.updateClock();
        passwordField.forceActiveFocus();
    }

    Connections {
        target: typeof sddm !== "undefined" ? sddm : null
        function onLoginFailed() {
            errorText.text = "Неверный пароль";
            passwordField.text = "";
            passwordField.forceActiveFocus();
        }
        function onLoginSucceeded() {
            errorText.text = "";
        }
    }

    // ---- 1280x720 stage -------------------------------------------
    Item {
        id: stage
        width: 1280
        height: 720
        anchors.centerIn: parent
        scale: Math.min(root.width / 1280, root.height / 720)
        transformOrigin: Item.Center

        // ---- header ----
        Item {
            id: header
            x: 48
            y: 38
            width: 1184
            height: 44

            RowLayout {
                anchors.left: parent.left
                anchors.verticalCenter: parent.verticalCenter
                spacing: 13

                Rectangle {
                    Layout.preferredWidth: 44
                    Layout.preferredHeight: 44
                    radius: 13
                    color: "#0AFFFFFF"
                    border.width: 1
                    border.color: "#29FFFFFF"

                    Image {
                        anchors.centerIn: parent
                        width: 35
                        height: 17
                        source: "brand.png"
                        sourceClipRect: Qt.rect(89, 0, 598, 284)
                        fillMode: Image.PreserveAspectFit
                        smooth: true
                    }
                }

                ColumnLayout {
                    spacing: 3

                    Text {
                        text: "Infinity OS"
                        color: root.text1
                        font.family: root.fontFamily
                        font.pixelSize: 19
                        font.weight: Font.Bold
                        font.letterSpacing: -0.2
                    }
                    Text {
                        text: "ВХОД В СИСТЕМУ"
                        color: root.text3
                        font.family: root.fontFamily
                        font.pixelSize: 10
                        font.weight: Font.Medium
                        font.letterSpacing: 1.5
                    }
                }
            }

            Column {
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                spacing: 6

                Text {
                    id: clockText
                    anchors.right: parent.right
                    text: "00:00"
                    color: root.text1
                    font.family: root.fontFamily
                    font.pixelSize: 28
                    font.weight: Font.Bold
                    font.letterSpacing: -0.6
                    horizontalAlignment: Text.AlignRight
                }
                Text {
                    id: dateText
                    anchors.right: parent.right
                    text: ""
                    color: root.text3
                    font.family: root.fontFamily
                    font.pixelSize: 11
                    font.weight: Font.Medium
                    font.letterSpacing: 0.5
                    horizontalAlignment: Text.AlignRight
                }
            }
        }

        // ---- left column ----
        Item {
            id: leftColumn
            x: 48
            width: 716
            height: leftInner.implicitHeight
            anchors.verticalCenter: parent.verticalCenter
            anchors.verticalCenterOffset: 18

            Column {
                id: leftInner
                width: parent.width
                spacing: 0

                Row {
                    spacing: 11
                    Rectangle {
                        width: 26
                        height: 2
                        radius: 1
                        color: root.accent
                        anchors.verticalCenter: parent.verticalCenter
                    }
                    Text {
                        text: "БЕЗОПАСНЫЙ ВХОД"
                        color: "#9aa8bd"
                        font.family: root.fontFamily
                        font.pixelSize: 11
                        font.weight: Font.Bold
                        font.letterSpacing: 2
                    }
                }

                Text {
                    width: parent.width
                    topPadding: 20
                    text: "С возвращением<br><font color=\"#a9b6ff\">в Infinity OS</font>"
                    textFormat: Text.StyledText
                    wrapMode: Text.WordWrap
                    color: root.text1
                    font.family: root.fontFamily
                    font.pixelSize: 54
                    font.weight: Font.Bold
                    lineHeight: 1.04
                    lineHeightMode: Text.ProportionalHeight
                    font.letterSpacing: -1.6
                }

                Text {
                    width: 470
                    topPadding: 18
                    text: "Войдите под своей учётной записью, чтобы продолжить работу. Рабочий стол, настройки и файлы останутся на месте."
                    wrapMode: Text.WordWrap
                    color: root.text2
                    font.family: root.fontFamily
                    font.pixelSize: 14
                    lineHeight: 1.6
                    lineHeightMode: Text.ProportionalHeight
                }

                Item {
                    width: 430
                    height: 38 + specsColumn.implicitHeight + 1

                    Rectangle {
                        y: 38
                        width: parent.width
                        height: 1
                        color: "#12FFFFFF"
                    }

                    Column {
                        id: specsColumn
                        y: 38
                        width: parent.width

                        Repeater {
                            model: [
                                { k: "Сеанс", v: "Domicile", s: " · Wayland" },
                                { k: "Система", v: "Infinity OS", s: " 0.1" },
                                { k: "Основа", v: "Arch Linux", s: " · x86_64" }
                            ]

                            delegate: Item {
                                width: specsColumn.width
                                height: 43

                                Text {
                                    id: specKey
                                    anchors.left: parent.left
                                    anchors.verticalCenter: parent.verticalCenter
                                    text: modelData.k
                                    color: root.text3
                                    font.family: root.fontFamily
                                    font.pixelSize: 11
                                    font.weight: Font.DemiBold
                                    font.letterSpacing: 1.4
                                }

                                Text {
                                    id: specValue
                                    anchors.right: parent.right
                                    anchors.verticalCenter: parent.verticalCenter
                                    text: modelData.v + "<font color=\"#7e8ca1\">" + modelData.s + "</font>"
                                    textFormat: Text.StyledText
                                    color: root.text1
                                    font.family: root.fontFamily
                                    font.pixelSize: 13
                                    font.weight: Font.DemiBold
                                }

                                Rectangle {
                                    anchors.left: specKey.right
                                    anchors.leftMargin: 12
                                    anchors.right: specValue.left
                                    anchors.rightMargin: 12
                                    anchors.verticalCenter: parent.verticalCenter
                                    height: 1
                                    color: "#12FFFFFF"
                                }

                                Rectangle {
                                    anchors.bottom: parent.bottom
                                    width: parent.width
                                    height: 1
                                    color: "#12FFFFFF"
                                }
                            }
                        }
                    }
                }
            }
        }

        // ---- login card ----
        Rectangle {
            id: card
            x: 828
            width: 404
            height: 470
            radius: 20
            color: "#BD0F1622"
            border.width: 1
            border.color: "#29FFFFFF"
            clip: true
            anchors.verticalCenter: parent.verticalCenter
            anchors.verticalCenterOffset: 22

            Rectangle {
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.top: parent.top
                height: 220
                radius: 20
                gradient: Gradient {
                    GradientStop { position: 0.0; color: "#0BFFFFFF" }
                    GradientStop { position: 0.5; color: "#00FFFFFF" }
                    GradientStop { position: 1.0; color: "#00000000" }
                }
            }

            Image {
                x: 165
                y: 28
                width: 74
                height: 74
                source: "avatar.png"
                fillMode: Image.PreserveAspectFit
                smooth: true
            }

            Image {
                x: 165 + 14
                y: 28 + 26
                width: 46
                height: 22
                source: "brand.png"
                sourceClipRect: Qt.rect(89, 0, 598, 284)
                fillMode: Image.PreserveAspectFit
                smooth: true
            }

            Text {
                x: 30
                y: 116
                width: 344
                horizontalAlignment: Text.AlignHCenter
                text: root.userName
                color: root.text1
                font.family: root.fontFamily
                font.pixelSize: 20
                font.weight: Font.Bold
            }

            Text {
                x: 30
                y: 144
                width: 344
                horizontalAlignment: Text.AlignHCenter
                text: "Локальный пользователь"
                color: root.text3
                font.family: root.fontFamily
                font.pixelSize: 11
                font.weight: Font.Medium
                font.letterSpacing: 0.5
            }

            Text {
                x: 30
                y: 182
                text: "ПАРОЛЬ"
                color: "#9aa8bd"
                font.family: root.fontFamily
                font.pixelSize: 11
                font.weight: Font.DemiBold
                font.letterSpacing: 1.3
            }

            Text {
                x: 30
                y: 182
                width: 344
                horizontalAlignment: Text.AlignRight
                text: "CAPS LOCK"
                color: "#fbbf24"
                font.family: root.fontFamily
                font.pixelSize: 10
                font.weight: Font.DemiBold
                font.letterSpacing: 1
                visible: root.capsOn
            }

            Rectangle {
                x: 27
                y: 201
                width: 350
                height: 52
                radius: 15
                color: "#1A7C6CF5"
                visible: passwordField.activeFocus
            }

            Rectangle {
                x: 30
                y: 204
                width: 344
                height: 46
                radius: 12
                color: "#0BFFFFFF"
                border.width: 1
                border.color: passwordField.activeFocus ? "#8C7C6CF5" : "#17FFFFFF"

                TextInput {
                    id: passwordField
                    x: 14
                    width: parent.width - 14 - 42
                    height: parent.height
                    verticalAlignment: TextInput.AlignVCenter
                    color: "#dbe3ef"
                    font.family: root.fontFamily
                    font.pixelSize: 17
                    font.letterSpacing: text.length > 0 ? 4 : 0
                    echoMode: root.passwordVisible ? TextInput.Normal : TextInput.Password
                    passwordCharacter: "•"
                    selectionColor: "#4D7C6CF5"
                    selectedTextColor: "#ffffff"
                    selectByMouse: true
                    onAccepted: root.doLogin()

                    Text {
                        anchors.verticalCenter: parent.verticalCenter
                        text: "Введите пароль"
                        color: "#6f7d92"
                        font.family: root.fontFamily
                        font.pixelSize: 13
                        visible: passwordField.text.length === 0
                    }
                }

                Item {
                    x: parent.width - 14 - 18
                    y: (parent.height - 18) / 2
                    width: 18
                    height: 18

                    Image {
                        anchors.fill: parent
                        source: "icon-eye.png"
                        opacity: 0.85
                        smooth: true
                    }
                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: root.passwordVisible = !root.passwordVisible
                    }
                }
            }

            Text {
                id: errorText
                x: 30
                y: 251
                width: 344
                height: 15
                horizontalAlignment: Text.AlignHCenter
                text: ""
                color: "#f87171"
                font.family: root.fontFamily
                font.pixelSize: 11
                visible: text.length > 0
            }

            Item {
                id: loginButton
                x: 30
                y: 269
                width: 344
                height: 46
                opacity: loginMouse.pressed ? 0.9 : 1

                Image {
                    anchors.fill: parent
                    source: "button.png"
                    fillMode: Image.Stretch
                    smooth: true
                }
                Text {
                    anchors.centerIn: parent
                    text: "Войти"
                    color: "#ffffff"
                    font.family: root.fontFamily
                    font.pixelSize: 15
                    font.weight: Font.Bold
                    font.letterSpacing: 0.2
                }
                MouseArea {
                    id: loginMouse
                    anchors.fill: parent
                    cursorShape: Qt.PointingHandCursor
                    onClicked: root.doLogin()
                }
            }

            Rectangle {
                id: sessionRow
                x: 30
                y: 331
                width: 344
                height: 40
                radius: 11
                color: "#08FFFFFF"
                border.width: 1
                border.color: "#17FFFFFF"

                Row {
                    x: 12
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 9

                    Image {
                        width: 16
                        height: 16
                        source: "icon-monitor.png"
                        opacity: 0.9
                        smooth: true
                    }
                    Text {
                        text: "Сеанс:"
                        color: root.text2
                        font.family: root.fontFamily
                        font.pixelSize: 12
                    }
                    Text {
                        id: sessionValue
                        text: root.sessionNameAt(root.currentSession)
                        color: root.text1
                        font.family: root.fontFamily
                        font.pixelSize: 12
                        font.weight: Font.DemiBold
                    }
                }

                Image {
                    anchors.right: parent.right
                    anchors.rightMargin: 12
                    anchors.verticalCenter: parent.verticalCenter
                    width: 14
                    height: 14
                    source: "icon-chevron.png"
                    opacity: 0.7
                    smooth: true
                }

                MouseArea {
                    anchors.fill: parent
                    cursorShape: Qt.PointingHandCursor
                    onClicked: root.cycleSession()
                }
            }

            Rectangle {
                x: 30
                y: 409
                width: 344
                height: 1
                color: "#14FFFFFF"
            }

            Item {
                id: rebootButton
                x: 30
                y: 409
                width: 132
                height: 34

                Rectangle {
                    anchors.fill: parent
                    radius: 9
                    color: rebootMouse.containsMouse ? "#0DFFFFFF" : "#00000000"
                    border.width: 1
                    border.color: rebootMouse.containsMouse ? "#17FFFFFF" : "#00000000"
                }
                Row {
                    anchors.centerIn: parent
                    spacing: 8
                    Image {
                        width: 15
                        height: 15
                        source: "icon-reboot.png"
                        smooth: true
                    }
                    Text {
                        text: "Перезагрузить"
                        color: rebootMouse.containsMouse ? root.text1 : "#9aa8bd"
                        font.family: root.fontFamily
                        font.pixelSize: 11
                    }
                }
                MouseArea {
                    id: rebootMouse
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: if (sddm.canReboot) sddm.reboot()
                }
            }

            Item {
                id: powerButton
                anchors.right: parent.right
                anchors.rightMargin: 30
                y: 409
                width: 112
                height: 34

                Rectangle {
                    anchors.fill: parent
                    radius: 9
                    color: powerMouse.containsMouse ? "#0DFFFFFF" : "#00000000"
                    border.width: 1
                    border.color: powerMouse.containsMouse ? "#17FFFFFF" : "#00000000"
                }
                Row {
                    anchors.centerIn: parent
                    spacing: 8
                    Image {
                        width: 15
                        height: 15
                        source: "icon-power.png"
                        smooth: true
                    }
                    Text {
                        text: "Выключить"
                        color: powerMouse.containsMouse ? root.text1 : "#9aa8bd"
                        font.family: root.fontFamily
                        font.pixelSize: 11
                    }
                }
                MouseArea {
                    id: powerMouse
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: if (sddm.canPowerOff) sddm.powerOff()
                }
            }
        }

        // ---- footer ----
        Item {
            x: 48
            y: 677
            width: 1184
            height: 16

            Text {
                anchors.left: parent.left
                anchors.verticalCenter: parent.verticalCenter
                text: "Infinity OS · Arch Linux · Domicile"
                color: "#5f6c80"
                font.family: root.fontFamily
                font.pixelSize: 11
                font.weight: Font.Medium
                font.letterSpacing: 0.6
            }

            Row {
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                spacing: 10

                Text {
                    text: "Раскладка"
                    color: "#5f6c80"
                    font.family: root.fontFamily
                    font.pixelSize: 11
                    font.weight: Font.Medium
                    font.letterSpacing: 0.6
                }
                Rectangle {
                    width: 34
                    height: 20
                    radius: 6
                    color: "#08FFFFFF"
                    border.width: 1
                    border.color: "#17FFFFFF"

                    Text {
                        anchors.centerIn: parent
                        text: root.layoutName
                        color: "#8e9cb1"
                        font.family: root.fontFamily
                        font.pixelSize: 10
                        font.weight: Font.DemiBold
                        font.letterSpacing: 1
                    }
                }
            }
        }
    }
}
