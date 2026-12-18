const React = require('react');

const MockMapView = React.forwardRef((props, _ref) => {
  const { children } = props;
  return React.createElement('MapView', props, children);
});

const Polygon = props => React.createElement('Polygon', props, props.children);
const Marker = props => React.createElement('Marker', props, props.children);

module.exports = MockMapView;
module.exports.default = MockMapView;
module.exports.Polygon = Polygon;
module.exports.Marker = Marker;
module.exports.PROVIDER_GOOGLE = 'google';
