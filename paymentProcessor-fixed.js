// payment-service/src/paymentProcessor.js - ИСПРАВЛЕННАЯ ВЕРСИЯ
const { v4: uuidv4 } = require('uuid');

// ИМПОРТИРУЕМ ЕДИНЫЙ CIRCUIT BREAKER
const globalCircuitBreaker = require('./circuit-breaker/simpleCircuitBreaker');

class PaymentProcessor {
    constructor() {
        this.payments = new Map();
        this.successRate = 0.8; // 80% успеха
        this.isServiceAvailable = true;

        // ИСПРАВЛЕНИЕ: Используем глобальный Circuit Breaker
        this.circuitBreaker = globalCircuitBreaker;
        console.log('[PaymentProcessor] Using global Circuit Breaker');
    }

    async processPayment(paymentData) {
        console.log(\💳 [Circuit Breaker Test] Processing payment for order: \\);

        if (!this.isServiceAvailable) {
            throw new Error('Payment service unavailable');
        }

        await new Promise(resolve => setTimeout(resolve, 500));

        const isSuccess = Math.random() < this.successRate;

        if (!isSuccess) {
            throw new Error('Payment gateway declined');
        }

        const paymentId = \pay_\\;
        const payment = {
            id: paymentId,
            orderId: paymentData.orderId,
            userId: paymentData.userId,
            amount: paymentData.amount,
            status: 'SUCCESS',
            currency: paymentData.currency || 'USD',
            timestamp: new Date().toISOString()
        };

        this.payments.set(paymentId, payment);
        console.log(\✅ Payment \ processed\);
        return payment;
    }

    async processPaymentWithCircuitBreaker(paymentData) {
        console.log(\🔧 [Circuit Breaker] Executing payment for order: \\);
        
        try {
            // ИСПРАВЛЕНИЕ: Используем глобальный Circuit Breaker
            const result = await this.circuitBreaker.execute(
                this.processPayment.bind(this),
                paymentData
            );
            
            console.log(\✅ [Circuit Breaker] Payment successful via Circuit Breaker: \\);
            return result;
            
        } catch (error) {
            console.log(\🔧 [Circuit Breaker] Circuit Breaker fallback triggered: \\);
            
            // Если Circuit Breaker открыт, используем fallback
            if (error.message === 'Circuit breaker is OPEN') {
                return this.circuitBreaker.fallbackPayment(paymentData.orderId, paymentData.amount);
            }
            
            // Другие ошибки прокидываем дальше
            throw error;
        }
    }

    async getPaymentStatus(paymentId) {
        const payment = this.payments.get(paymentId);
        if (!payment) throw new Error(\Payment \ not found\);
        return payment;
    }

    async refundPayment(paymentId, amount, reason) {
        const payment = this.payments.get(paymentId);
        if (!payment) throw new Error(\Payment \ not found\);

        const refundId = \ef_\\;
        const refund = {
            id: refundId,
            paymentId,
            amount,
            reason,
            status: 'REFUNDED',
            timestamp: new Date().toISOString()
        };

        payment.status = 'REFUNDED';
        payment.refund = refund;
        console.log(\💸 Refund \ processed\);
        return refund;
    }

    // Методы для тестирования
    toggleServiceAvailability() {
        this.isServiceAvailable = !this.isServiceAvailable;
        console.log(\[PaymentProcessor] Service availability: \\);
        return this.isServiceAvailable;
    }

    setSuccessRate(rate) {
        this.successRate = rate;
        console.log(\[PaymentProcessor] Success rate set to: \\);
    }

    getCircuitBreakerStats() {
        return this.circuitBreaker.getStats();
    }

    forceCircuitBreakerOpen() {
        this.circuitBreaker.forceOpen();
        console.log('[PaymentProcessor] Circuit Breaker forced OPEN');
    }

    resetCircuitBreaker() {
        this.circuitBreaker.reset();
        console.log('[PaymentProcessor] Circuit Breaker reset');
    }
}

module.exports = new PaymentProcessor();
