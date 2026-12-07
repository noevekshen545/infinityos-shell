/*
 * Infinity OS — плоские клавиши предпросмотра (замена штатного Key.qml).
 * Повторяет поведение штатной клавиши, но рисует полупрозрачную плитку
 * со скруглением, как в design/calamares-demo.html.
 */
import QtQuick

Item {
    id: key

    property string mainLabel: "A"
    property var secondaryLabels: [];

    property var iconSource;

    property var keyImageLeft: ""
    property var keyImageRight: ""
    property var keyImageCenter: ""

    property color keyColor: "#0effffff"
    property color keyHoverColor: "#17ffffff"
    property color keyPressedColor: "#4d7c6cf5"
    property color keyBorderColor: "#12ffffff"
    property color keyPressedBorderColor: "#667c6cf5"
    property int keyRadius: 5
    property int keyBounds: 2
    property var keyPressedColorOpacity: 1

    property var mainFontFamily: "Roboto"
    property color mainFontColor: "#cdd6e5"
    property int mainFontSize: 14

    property var secondaryFontFamily: "Roboto"
    property color secondaryFontColor: "#8b96a8"
    property int secondaryFontSize: 9

    property bool secondaryLabelVisible: true

    property bool isChekable;
    property bool isChecked;

    property bool upperCase;

    signal clicked()
    signal alternatesClicked(string symbol)

    Item {
        anchors.fill: parent
        anchors.margins: key.keyBounds
        visible: key.keyImageLeft != "" || key.keyImageCenter != "" || key.keyImageRight != "" ? 1 : 0
        Image {
            id: backgroundImage_left
            anchors.left: parent.left
            height: parent.height
            fillMode: Image.PreserveAspectFit
            source: key.keyImageLeft
        }
        Image {
            id: backgroundImage_right
            anchors.right: parent.right
            height: parent.height
            fillMode: Image.PreserveAspectFit
            source: key.keyImageRight
        }
        Image {
            id: backgroundImage_center
            anchors.fill: parent
            anchors.leftMargin: backgroundImage_left.width - 1
            anchors.rightMargin: backgroundImage_right.width - 1
            height: parent.height
            fillMode: Image.Stretch
            source: key.keyImageCenter
        }
    }

    Rectangle {
        id: backgroundItem
        anchors.fill: parent
        anchors.margins: key.keyBounds
        radius: key.keyRadius
        color: ( key.isChecked || mouseArea.pressed )
               ? key.keyPressedColor
               : ( mouseArea.containsMouse ? key.keyHoverColor : key.keyColor )
        border.width: 1
        border.color: ( key.isChecked || mouseArea.pressed )
                      ? key.keyPressedBorderColor
                      : key.keyBorderColor
        opacity: key.keyPressedColorOpacity
    }

    Column
    {
        anchors.centerIn: backgroundItem
        spacing: key.secondaryLabels.length > 0 ? 1 : 0

        Text {
            id: secondaryLabelsItem
            smooth: true
            anchors.right: parent.right
            visible: key.secondaryLabelVisible
            text: secondaryLabels.length > 0 ? secondaryLabels : ""
            color: secondaryFontColor

            font.pixelSize: secondaryFontSize
            font.weight: Font.Light
            font.family: secondaryFontFamily
            font.capitalization: upperCase ? Font.AllUppercase :
                                                     Font.MixedCase
        }

        Row {
            anchors.horizontalCenter: parent.horizontalCenter

            Image {
                id: icon
                smooth: true
                anchors.verticalCenter: parent.verticalCenter
                source: iconSource
                sourceSize.height: key.height * 0.42
            }

            Text {
                id: mainLabelItem
                smooth: true
                anchors.verticalCenter: parent.verticalCenter
                text: mainLabel
                color: mainFontColor
                visible: !iconSource

                font.pixelSize: mainFontSize
                font.weight: Font.Light
                font.family: mainFontFamily
                font.capitalization: upperCase ? Font.AllUppercase :
                                                         Font.MixedCase
            }
        }
    }

    Row {
        id: alternatesRow
        property int selectedIndex: -1
        visible: false
        anchors.bottom: backgroundItem.top
        anchors.left: backgroundItem.left

        Repeater {
            model: secondaryLabels.length

            Rectangle {
                property bool isSelected: alternatesRow.selectedIndex === index
                color: isSelected ? mainLabelItem.color : key.keyPressedColor
                height: backgroundItem.height
                width: backgroundItem.width
                radius: key.keyRadius

                Text {
                    anchors.centerIn: parent
                    text: secondaryLabels[ index ]
                    font: mainLabelItem.font
                    color: isSelected ? key.keyPressedColor : mainLabelItem.color
                }
            }
        }
    }

    MouseArea {
        id: mouseArea
        anchors.fill: parent
        hoverEnabled: true
        onPressAndHold: alternatesRow.visible = true
        onClicked: {
            if (key.isChekable) key.isChecked = !key.isChecked
            key.clicked()
        }

        onReleased: {
            alternatesRow.visible = false
            if (alternatesRow.selectedIndex > -1)
                key.alternatesClicked(secondaryLabels[alternatesRow.selectedIndex])
        }

        onMouseXChanged: {
            alternatesRow.selectedIndex =
            (mouseY < 0 && mouseX > 0 && mouseY < alternatesRow.width) ?
                        Math.floor(mouseX / backgroundItem.width) :
                        -1;
        }
    }
}
