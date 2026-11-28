const React = require('react');
const {View} = require('react-native');
const NativeView = ({children, ...props}) => React.createElement(View, props, children);
const Camera = React.forwardRef(({children, ...props}, ref) => {React.useImperativeHandle(ref, () => ({fitBounds: jest.fn()})); return React.createElement(View, props, children);});
module.exports = {Map: NativeView, Camera, GeoJSONSource: NativeView, Layer: NativeView};
