const mongoose = require('mongoose');

/**
 * BaseModel
 *
 * Base OOP entity class loaded into Mongoose schemas via `schema.loadClass(...)`.
 * Methods defined here become instance methods on hydrated documents; static methods
 * become Model static helpers; getters become Mongoose virtuals.
 */
class BaseModel {
  isRecordActive() {
    if (typeof this.status === 'string') {
      return this.status === 'ACTIVE';
    }
    if (typeof this.isActive === 'boolean') {
      return this.isActive;
    }
    return true;
  }

  toSafeObject(omitFields = []) {
    const obj = typeof this.toObject === 'function' ? this.toObject() : { ...this };
    for (const field of omitFields) {
      delete obj[field];
    }
    return obj;
  }

  static findActive(filter = {}) {
    return this.find({ status: 'ACTIVE', ...filter });
  }

  static findActiveById(id) {
    return this.findOne({ _id: id, status: 'ACTIVE' });
  }
}

/**
 * Attach an OOP entity class to a Mongoose schema via `schema.loadClass`,
 * register (or reuse) the Mongoose model, and expose `Model.EntityClass`.
 */
function defineModel(name, schema, EntityClass) {
  if (EntityClass) {
    schema.loadClass(EntityClass);
  }
  const Model = mongoose.models[name] || mongoose.model(name, schema);
  if (EntityClass) {
    Model.EntityClass = EntityClass;
  }
  return Model;
}

module.exports = {
  BaseModel,
  defineModel
};
