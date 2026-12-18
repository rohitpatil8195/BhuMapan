class MockRBush {
  constructor() {
    this.items = [];
  }

  load(items) {
    if (Array.isArray(items)) {
      this.items.push(...items);
    }
    return this;
  }

  insert(item) {
    this.items.push(item);
    return this;
  }

  search(bbox) {
    if (!bbox) {
      return this.items.slice();
    }

    return this.items.filter(item => {
      if (
        typeof item?.minX !== 'number' ||
        typeof item?.minY !== 'number' ||
        typeof item?.maxX !== 'number' ||
        typeof item?.maxY !== 'number'
      ) {
        return false;
      }

      return !(
        item.maxX < bbox.minX ||
        item.minX > bbox.maxX ||
        item.maxY < bbox.minY ||
        item.minY > bbox.maxY
      );
    });
  }

  clear() {
    this.items = [];
    return this;
  }
}

module.exports = MockRBush;
module.exports.default = MockRBush;
