const geolocation = {
  requestAuthorization: () => undefined,
  getCurrentPosition: (_success, error) => {
    error?.({
      code: 2,
      message: 'Geolocation is unavailable in the Jest environment.',
    });
  },
  watchPosition: () => 0,
  clearWatch: () => undefined,
  stopObserving: () => undefined,
};

module.exports = geolocation;
module.exports.default = geolocation;
