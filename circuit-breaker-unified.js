// circuit-breaker-unified.js
// Создаем единый глобальный Circuit Breaker

const SimpleCircuitBreaker = require('./circuit-breaker/simpleCircuitBreaker');

// ЕДИНЫЙ Circuit Breaker для всего приложения
const globalCircuitBreaker = new SimpleCircuitBreaker({
    failureThreshold: 2,
    resetTimeout: 15000
});

module.exports = globalCircuitBreaker;
