const { AppError, BadRequestError } = require('./AppError');

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;

class BaseService {
  fail(message, statusCode = 400, details = undefined) {
    return new AppError(message, statusCode, details);
  }

  isValidObjectId(value) {
    return typeof value === 'string' && OBJECT_ID_REGEX.test(value);
  }

  assertValidObjectId(value, message = 'Invalid identifier.') {
    if (!this.isValidObjectId(String(value || ''))) {
      throw new BadRequestError(message);
    }
  }
}

module.exports = BaseService;
