/**
 * BaseController
 *
 * Provides consistent JSON response helpers and safe Express handler binding
 * so subclass methods can be passed directly to Express routes without losing
 * `this` context or repeating try/catch boilerplate.
 */
class BaseController {
  /**
   * Wrap an instance method as an Express route handler with bound `this`
   * and automatic async error forwarding to `next`.
   */
  handle(methodName) {
    const fn = this[methodName];
    if (typeof fn !== 'function') {
      throw new TypeError(`${this.constructor.name}.${methodName} is not a function`);
    }
    const controller = this;
    return async function boundHandler(req, res, next) {
      try {
        return await fn.call(controller, req, res, next);
      } catch (error) {
        if (typeof next === 'function') {
          return next(error);
        }
        throw error;
      }
    };
  }

  /**
   * Export a plain object of bound Express handlers so legacy route files and
   * unit tests importing destructured controller functions stay 100% compatible.
   */
  toHandlers(methodNames) {
    return methodNames.reduce((acc, name) => {
      acc[name] = this.handle(name);
      return acc;
    }, {});
  }

  ok(res, data, extra = {}) {
    return res.status(200).json({
      success: true,
      ...extra,
      ...(data !== undefined ? { data } : {})
    });
  }

  created(res, data, extra = {}) {
    return res.status(201).json({
      success: true,
      ...extra,
      ...(data !== undefined ? { data } : {})
    });
  }

  fail(res, statusCode, message, extra = {}) {
    return res.status(statusCode).json({
      success: false,
      message,
      ...extra
    });
  }
}

module.exports = BaseController;
