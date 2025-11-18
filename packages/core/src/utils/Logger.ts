import chalk from 'chalk';

export type LogLevel = 'info' | 'success' | 'warn' | 'error' | 'debug';

export class Logger {
  private prefix: string;

  constructor(prefix: string = '') {
    this.prefix = prefix;
  }

  info(message: string): void {
    console.log(chalk.blue(`[INFO]${this.prefix ? ` [${this.prefix}]` : ''} ${message}`));
  }

  success(message: string): void {
    console.log(chalk.green(`[SUCCESS]${this.prefix ? ` [${this.prefix}]` : ''} ${message}`));
  }

  warn(message: string): void {
    console.log(chalk.yellow(`[WARN]${this.prefix ? ` [${this.prefix}]` : ''} ${message}`));
  }

  error(message: string, error?: Error): void {
    console.log(chalk.red(`[ERROR]${this.prefix ? ` [${this.prefix}]` : ''} ${message}`));
    if (error) {
      console.log(chalk.red(error.stack || error.message));
    }
  }

  debug(message: string): void {
    console.log(chalk.gray(`[DEBUG]${this.prefix ? ` [${this.prefix}]` : ''} ${message}`));
  }
}
