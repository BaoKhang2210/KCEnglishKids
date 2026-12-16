const { NotFoundError } = require('../core');

const notFound = (req, res, next) => {
  res.status(404);
  next(new NotFoundError(`Not Found - ${req.originalUrl}`));
};

const errorHandler = (err, req, res, next) => {
  const isMongoClientError = err.name === 'ValidationError' || err.name === 'CastError' || err.code === 11000;
  const statusCode = err.statusCode || (isMongoClientError ? 400 : (res.statusCode >= 400 ? res.statusCode : 500));
  const duplicateMessage =
    err.code === 11000 && (err.keyPattern?.normalizedName || err.keyPattern?.name)
      ? 'Tên lớp học đã tồn tại. Vui lòng chọn tên khác.'
      : err.code === 11000 && err.keyPattern?.teacher
        ? 'Giáo viên đã có một lớp đang hoạt động hoặc sắp mở.'
        : null;

  const payload = {
    success: false,
    message: duplicateMessage || err.message || 'Internal Server Error',
    stack: process.env.NODE_ENV === 'production' ? null : err.stack
  };
  if (err.details !== undefined) {
    payload.details = err.details;
  }
  res.status(statusCode).json(payload);
};

module.exports = { notFound, errorHandler };
