/*
 * Infinity OS — страница «Учётная запись» на штатном модуле usersq.
 * Вёрстка повторяет демо: две карточки с полями и понятные подсказки.
 * Проверки и запись пользователя остаются за Calamares.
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
    readonly property color okColor: "#34d399"
    readonly property color badColor: "#f87171"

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
                color: "#22d3ee"
                anchors.verticalCenter: parent.verticalCenter
            }

            Text {
                text: qsTr("УСТАНОВКА · ШАГ 5")
                color: "#22d3ee"
                font.pixelSize: 9
                font.weight: Font.DemiBold
                font.letterSpacing: 1.2
            }
        }

        Text {
            topPadding: 8
            text: qsTr("Учётная запись")
            color: page.textMain
            font.pixelSize: 26
            font.weight: Font.DemiBold
            font.letterSpacing: -0.4
        }

        Text {
            topPadding: 6
            text: qsTr("Локальный профиль без облака и сетевых сервисов.")
            color: page.textMuted
            font.pixelSize: 12
        }
    }

    Flickable {
        id: scroll
        x: 34
        y: 122
        width: parent.width - 68
        height: parent.height - 138
        contentWidth: width
        contentHeight: form.implicitHeight
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        ScrollBar.vertical: ScrollBar { active: true }

        ColumnLayout {
            id: form
            width: scroll.width
            spacing: 12

            /* ---------- профиль ---------- */
            Rectangle {
                Layout.fillWidth: true
                Layout.preferredHeight: profile.implicitHeight + 36
                radius: 14
                color: page.cardBg
                border.width: 1
                border.color: page.cardBorder

                ColumnLayout {
                    id: profile
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.margins: 18
                    spacing: 10

                    Text {
                        text: qsTr("ПРОФИЛЬ")
                        color: page.textMuted
                        font.pixelSize: 8
                        font.weight: Font.DemiBold
                        font.letterSpacing: 1.1
                    }

                    Row {
                        Layout.fillWidth: true
                        spacing: 14

                        Column {
                            width: (parent.width - 14) / 2
                            spacing: 5

                            Text {
                                text: qsTr("Как Вас зовут?")
                                color: page.textDim
                                font.pixelSize: 10
                            }

                            TextField {
                                id: fullNameField
                                width: parent.width
                                height: 38
                                enabled: config.isEditable("fullName")
                                placeholderText: qsTr("Ваше полное имя")
                                text: config.fullName
                                onTextEdited: config.setFullName(text)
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
                                    border.color: fullNameField.activeFocus ? page.accent : page.fieldBorder
                                }
                            }
                        }

                        Column {
                            width: (parent.width - 14) / 2
                            spacing: 5

                            Text {
                                text: qsTr("Имя для входа")
                                color: page.textDim
                                font.pixelSize: 10
                            }

                            TextField {
                                id: loginField
                                width: parent.width
                                height: 38
                                enabled: config.isEditable("loginName")
                                placeholderText: qsTr("логин")
                                text: config.loginName
                                validator: RegularExpressionValidator { regularExpression: /[a-z_][a-z0-9_-]*[$]?$/ }
                                onTextEdited: config.setLoginName(text)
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
                                    border.color: !loginField.acceptableInput ? page.badColor
                                                  : (loginField.activeFocus ? page.accent : page.fieldBorder)
                                }
                            }

                            Text {
                                width: parent.width
                                text: qsTr("Строчные латинские буквы, цифры, «_» и «-».")
                                color: !loginField.acceptableInput ? page.badColor : page.textMuted
                                font.pixelSize: 8
                                wrapMode: Text.WordWrap
                            }
                        }
                    }

                    Column {
                        Layout.fillWidth: true
                        spacing: 5

                        Text {
                            text: qsTr("Имя компьютера")
                            color: page.textDim
                            font.pixelSize: 10
                        }

                        TextField {
                            id: hostField
                            width: parent.width
                            height: 38
                            placeholderText: qsTr("Имя Компьютера")
                            text: config.hostname
                            validator: RegularExpressionValidator { regularExpression: /[a-zA-Z0-9][-a-zA-Z0-9_]+/ }
                            onTextEdited: config.setHostName(text)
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
                                border.color: !hostField.acceptableInput ? page.badColor
                                              : (hostField.activeFocus ? page.accent : page.fieldBorder)
                            }
                        }
                    }
                }
            }

            /* ---------- пароль ---------- */
            Rectangle {
                Layout.fillWidth: true
                Layout.preferredHeight: passwordColumn.implicitHeight + 36
                radius: 14
                color: page.cardBg
                border.width: 1
                border.color: page.cardBorder

                ColumnLayout {
                    id: passwordColumn
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.margins: 18
                    spacing: 10

                    Text {
                        text: qsTr("ПАРОЛЬ")
                        color: page.textMuted
                        font.pixelSize: 8
                        font.weight: Font.DemiBold
                        font.letterSpacing: 1.1
                    }

                    Row {
                        Layout.fillWidth: true
                        spacing: 14

                        Column {
                            width: (parent.width - 14) / 2
                            spacing: 5

                            Text {
                                text: qsTr("Пароль")
                                color: page.textDim
                                font.pixelSize: 10
                            }

                            TextField {
                                id: passwordField
                                width: parent.width
                                height: 38
                                placeholderText: qsTr("Пароль")
                                text: config.userPassword
                                echoMode: TextInput.Password
                                passwordMaskDelay: 300
                                inputMethodHints: Qt.ImhNoAutoUppercase
                                onTextEdited: config.setUserPassword(text)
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
                                    border.color: passwordField.activeFocus ? page.accent : page.fieldBorder
                                }
                            }
                        }

                        Column {
                            width: (parent.width - 14) / 2
                            spacing: 5

                            Text {
                                text: qsTr("Повторите пароль")
                                color: page.textDim
                                font.pixelSize: 10
                            }

                            TextField {
                                id: passwordRepeat
                                width: parent.width
                                height: 38
                                placeholderText: qsTr("Повторите Пароль")
                                echoMode: TextInput.Password
                                passwordMaskDelay: 300
                                inputMethodHints: Qt.ImhNoAutoUppercase
                                onTextEdited: config.setUserPasswordSecondary(text)
                                color: page.textMain
                                placeholderTextColor: "#525f73"
                                selectionColor: "#3a2f6e"
                                selectedTextColor: "#ffffff"
                                font.pixelSize: 11
                                leftPadding: 12
                                rightPadding: 12

                                readonly property bool matches: text.length > 0 && text === passwordField.text

                                background: Rectangle {
                                    radius: 9
                                    color: page.fieldBg
                                    border.width: 1
                                    border.color: passwordRepeat.text.length > 0 && !passwordRepeat.matches ? page.badColor
                                                  : (passwordRepeat.activeFocus ? page.accent : page.fieldBorder)
                                }
                            }
                        }
                    }

                    Text {
                        Layout.fillWidth: true
                        visible: config.userPasswordMessage !== ""
                        text: config.userPasswordMessage
                        color: config.userPasswordValidity === 0 ? page.okColor : page.badColor
                        font.pixelSize: 9
                        wrapMode: Text.WordWrap
                    }

                    CheckBox {
                        id: reusePassword
                        visible: config.writeRootPassword
                        checked: config.reuseUserPasswordForRoot
                        onToggled: config.setReuseUserPasswordForRoot(checked)
                        text: qsTr("Использовать тот же пароль для аккаунта администратора.")

                        contentItem: Text {
                            leftPadding: reusePassword.indicator.width + 10
                            text: reusePassword.text
                            color: page.textDim
                            font.pixelSize: 10
                            verticalAlignment: Text.AlignVCenter
                            wrapMode: Text.WordWrap
                        }

                        indicator: Rectangle {
                            x: 0
                            y: (reusePassword.height - height) / 2
                            width: 16
                            height: 16
                            radius: 4
                            color: reusePassword.checked ? page.accent : page.fieldBg
                            border.width: 1
                            border.color: reusePassword.checked ? page.accent : "#3a465c"

                            Text {
                                anchors.centerIn: parent
                                visible: reusePassword.checked
                                text: "✓"
                                color: "#ffffff"
                                font.pixelSize: 10
                                font.bold: true
                            }
                        }
                    }
                }
            }

            /* ---------- пароль администратора ---------- */
            Rectangle {
                Layout.fillWidth: true
                Layout.preferredHeight: config.writeRootPassword && !reusePassword.checked
                                        ? rootPasswordColumn.implicitHeight + 36 : 0
                visible: config.writeRootPassword && !reusePassword.checked
                radius: 14
                color: page.cardBg
                border.width: 1
                border.color: page.cardBorder

                ColumnLayout {
                    id: rootPasswordColumn
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.margins: 18
                    spacing: 10

                    Text {
                        text: qsTr("АДМИНИСТРАТОР")
                        color: page.textMuted
                        font.pixelSize: 8
                        font.weight: Font.DemiBold
                        font.letterSpacing: 1.1
                    }

                    Row {
                        Layout.fillWidth: true
                        spacing: 14

                        Column {
                            width: (parent.width - 14) / 2
                            spacing: 5

                            Text {
                                text: qsTr("Пароль администратора")
                                color: page.textDim
                                font.pixelSize: 10
                            }

                            TextField {
                                id: rootPasswordField
                                width: parent.width
                                height: 38
                                placeholderText: qsTr("Пароль")
                                text: config.rootPassword
                                echoMode: TextInput.Password
                                passwordMaskDelay: 300
                                onTextEdited: config.setRootPassword(text)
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
                                    border.color: rootPasswordField.activeFocus ? page.accent : page.fieldBorder
                                }
                            }
                        }

                        Column {
                            width: (parent.width - 14) / 2
                            spacing: 5

                            Text {
                                text: qsTr("Повторите пароль")
                                color: page.textDim
                                font.pixelSize: 10
                            }

                            TextField {
                                id: rootPasswordRepeat
                                width: parent.width
                                height: 38
                                placeholderText: qsTr("Повторите Пароль")
                                echoMode: TextInput.Password
                                passwordMaskDelay: 300
                                onTextEdited: config.setRootPasswordSecondary(text)
                                color: page.textMain
                                placeholderTextColor: "#525f73"
                                selectionColor: "#3a2f6e"
                                selectedTextColor: "#ffffff"
                                font.pixelSize: 11
                                leftPadding: 12
                                rightPadding: 12

                                readonly property bool matches: text.length > 0 && text === rootPasswordField.text

                                background: Rectangle {
                                    radius: 9
                                    color: page.fieldBg
                                    border.width: 1
                                    border.color: rootPasswordRepeat.text.length > 0 && !rootPasswordRepeat.matches ? page.badColor
                                                  : (rootPasswordRepeat.activeFocus ? page.accent : page.fieldBorder)
                                }
                            }
                        }
                    }
                }
            }

            Item { Layout.fillHeight: true }
        }
    }
}
