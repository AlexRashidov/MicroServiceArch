class SimpleCircuitBreaker {
    constructor(options = {}) {
        this.failureThreshold = options.failureThreshold || 3;
        this.resetTimeout = options.resetTimeout || 10000; // 10 секунд
        this.failures = 0;
        this.state = 'CLOSED'; // CLOSED, OPEN, HALF_OPEN
        this.nextAttempt = Date.now();
        this.totalRequests = 0;
        this.failedRequests = 0;
    }

    async execute(fn, ...args) {
        this.totalRequests++;

        // Если Circuit Breaker открыт
        if (this.state === 'OPEN') {
            if (Date.now() > this.nextAttempt) {
                console.log('🔄 Circuit Breaker transitioning to HALF_OPEN');
                this.state = 'HALF_OPEN';
            } else {
                console.log('🚫 Circuit Breaker is OPEN - using fallback');
                throw new Error('Circuit breaker is OPEN');
            }
        }

        try {
            const result = await fn(...args);
            this.onSuccess();
            return result;
        } catch (error) {
            this.onFailure();
            throw error;
        }
    }

    onSuccess() {
        this.failures = 0;
        if (this.state === 'HALF_OPEN') {
            this.state = 'CLOSED';
            console.log('✅ Circuit Breaker CLOSED after successful half-open test');
        }
    }

    onFailure() {
        this.failedRequests++;
        this.failures++;

        if (this.failures >= this.failureThreshold) {
            this.state = 'OPEN';
            this.nextAttempt = Date.now() + this.resetTimeout;
            console.log(`🔴 Circuit Breaker OPEN until ${new Date(this.nextAttempt).toISOString()}`);
        }
    }

    // Fallback функция
    fallbackPayment(orderId, amount) {
        console.log(`🔄 Using fallback for order ${orderId}`);

        return {
            success: true,
            status: 'PENDING',
            paymentId: `fallback_${Date.now()}_${orderId}`,
            message: 'Payment processing delayed (Circuit Breaker fallback)',
            fallback: true,
            timestamp: new Date().toISOString()
        };
    }

    // Статистика
    getStats() {
        return {
            state: this.state,
            failures: this.failures,
            failureThreshold: this.failureThreshold,
            totalRequests: this.totalRequests,
            failedRequests: this.failedRequests,
            failureRate: this.totalRequests > 0 ? (this.failedRequests / this.totalRequests * 100).toFixed(2) + '%' : '0%',
            nextAttempt: this.state === 'OPEN' ? new Date(this.nextAttempt).toISOString() : 'N/A'
        };
    }

    // Для тестирования
    forceOpen() {
        this.state = 'OPEN';
        this.nextAttempt = Date.now() + this.resetTimeout;
        console.log('🧪 Circuit Breaker forced OPEN');
    }

    reset() {
        this.state = 'CLOSED';
        this.failures = 0;
        console.log('🔄 Circuit Breaker reset to CLOSED');
    }
}

module.exports = SimpleCircuitBreaker;