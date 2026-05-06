/**
 * Decision Engine - 入口文件
 * Express应用 + 路由挂载 + 优雅关闭
 */
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './utils/config';
import { logger } from './utils/logger';
import { getDatabase, closeDatabase } from './models/database';
import { authMiddleware } from './api/middleware/auth';
import { errorHandler, notFoundHandler } from './api/middleware/errorHandler';
import rulesRouter from './api/routes/rules';
import decisionsRouter from './api/routes/decisions';
import flowsRouter from './api/routes/flows';
import statsRouter from './api/routes/stats';

const app = express();

// 中间件
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// 认证
app.use('/api', authMiddleware);

// 路由
app.use('/api/rules', rulesRouter);
app.use('/api/decisions', decisionsRouter);
app.use('/api/flows', flowsRouter);
app.use('/api/stats', statsRouter);
app.use('/api/admin/rules', rulesRouter); // admin也用rules router (conflicts endpoint)

// 错误处理
app.use(notFoundHandler);
app.use(errorHandler);

// 启动服务
const server = app.listen(config.port, () => {
  // 初始化数据库
  getDatabase();
  logger.info(`Decision Engine running on port ${config.port} [${config.nodeEnv}]`);
});

// 优雅关闭
function gracefulShutdown(signal: string) {
  logger.info(`${signal} received, shutting down gracefully...`);
  server.close(() => {
    closeDatabase();
    logger.info('Server closed');
    process.exit(0);
  });

  // 强制退出超时
  setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10000);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

export { app, server };
