// payment-service/src/paymentProcessor.js
const { v4: uuidv4 } = require('uuid');
const SimpleCircuitBreaker = require('./circuit-breaker/simpleCircuitBreaker');

class PaymentProcessor {
    constructor() {
        this.payments = new Map();
        this.successRate = 0.8; // 80% успеха
        this.isServiceAvailable = true;

        // Circuit Breaker
        this.circuitBreaker = new SimpleCircuitBreaker({
            failureThreshold: 2,
            resetTimeout: 15000
        });
    }

    async processPayment(paymentData) {
        console.log(`💳 Processing payment for order: ${paymentData.orderId}`);

        if (!this.isServiceAvailable) {
            throw new Error('Payment service unavailable');
        }

        await new Promise(resolve => setTimeout(resolve, 500));

        const isSuccess = Math.random() < this.successRate;

        if (!isSuccess) {
            throw new Error('Payment gateway declined');
        }

        const paymentId = `pay_${uuidv4().slice(0, 8)}`;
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
        console.log(`✅ Payment ${paymentId} processed`);
        return payment;
    }

    async processPaymentWithCircuitBreaker(paymentData) {
        try {
            return await this.circuitBreaker.execute(
                this.processPayment.bind(this),
                paymentData
            );
        } catch (error) {
            console.log(`🔧 Circuit Breaker fallback triggered: ${error.message}`);
            return this.circuitBreaker.fallbackPayment(paymentData.orderId, paymentData.amount);
        }
    }

    async getPaymentStatus(paymentId) {
        const payment = this.payments.get(paymentId);
        if (!payment) throw new Error(`Payment ${paymentId} not found`);
        return payment;
    }

    async refundPayment(paymentId, amount, reason) {
        const payment = this.payments.get(paymentId);
        if (!payment) throw new Error(`Payment ${paymentId} not found`);

        const refundId = `ref_${uuidv4().slice(0, 8)}`;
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
        console.log(`💸 Refund ${refundId} processed`);
        return refund;
    }

    // Методы для тестирования
    toggleServiceAvailability() {
        this.isServiceAvailable = !this.isServiceAvailable;
        return this.isServiceAvailable;
    }

    setSuccessRate(rate) {
        this.successRate = rate;
    }

    getCircuitBreakerStats() {
        return this.circuitBreaker.getStats();
    }

    forceCircuitBreakerOpen() {
        this.circuitBreaker.forceOpen();
    }

    resetCircuitBreaker() {
        this.circuitBreaker.reset();
    }
}

module.exports = new PaymentProcessor();