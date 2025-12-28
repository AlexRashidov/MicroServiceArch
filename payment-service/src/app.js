const express = require('express');
const grpcServer = require('./grpc/server');
const paymentProcessor = require('./paymentProcessor');
const kafkaConsumer = require('./kafka/consumer');  // ← ДОБАВЬ ЭТОТ ИМПОРТ!

const app = express();
const PORT = process.env.PORT || 3006;
const consul = require('consul');


app.use(express.json());

// Простой REST API
app.post('/api/payments/process', async (req, res) => {
    try {
        const result = await paymentProcessor.processPayment(req.body);
        res.json(result);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.get('/api/payments/:id', async (req, res) => {
    try {
        const payment = await paymentProcessor.getPaymentStatus(req.params.id);
        res.json(payment);
    } catch (error) {
        res.status(404).json({ error: error.message });
    }
});

app.get('/health', (req, res) => {
    res.json({
        status: 'OK',
        service: 'payment',
        port: PORT,
        timestamp: new Date().toISOString()
    });
});

const registerWithConsul = async () => {
    try {
        const consulClient = new consul({
            host: process.env.CONSUL_HOST || 'consul',
            port: 8500,
            promisify: true
        });

        await consulClient.agent.service.register({
            id: `payment-service-${PORT}`,
            name: 'payment-service',
            address: 'payment-service',
            port: parseInt(PORT),
            tags: ['payment', 'grpc', 'circuit-breaker', 'kafka'],
            check: {
                http: `http://payment-service:${PORT}/health`,
                interval: '10s',
                timeout: '5s',
                deregistercriticalserviceafter: '1m'
            }
        });
        console.log(`✅ Payment service ${PORT} registered with Consul`);
    } catch (error) {
        console.error('❌ Consul registration failed:', error.message);
        setTimeout(registerWithConsul, 5000);
    }
};


// Запуск
async function startServer() {
    try {
        // REST сервер
        app.listen(PORT, '0.0.0.0', () => {
            console.log(`✅ Payment REST Service running on port ${PORT}`);
        });

        // gRPC сервер
        grpcServer.start();

        // Kafka Consumer ← ДОБАВЬ ЭТО!
        console.log('🔄 Connecting to Kafka...');
        await kafkaConsumer.connect();
        console.log('✅ Kafka Consumer connected and listening for payment requests');

        console.log(`
        🚀 Payment Service Started
        ============================
        REST API: http://localhost:${PORT}
        gRPC:     localhost:50051
        Health:   http://localhost:${PORT}/health
        Kafka:    Listening on payment-requests topic
        `);

    } catch (error) {
        console.error('❌ Failed to start payment service:', error);
        process.exit(1);
    }
    await registerWithConsul();

}

// Graceful shutdown
process.on('SIGINT', async () => {
    console.log('Shutting down Payment Service...');
    await kafkaConsumer.disconnect();
    grpcServer.stop();
    process.exit(0);
});
// Circuit Breaker эндпоинты
app.get('/api/circuit-breaker/stats', (req, res) => {
    res.json(paymentProcessor.getCircuitBreakerStats());
});

app.post('/api/circuit-breaker/force-open', (req, res) => {
    paymentProcessor.forceCircuitBreakerOpen();
    res.json({ message: 'Circuit Breaker forced OPEN' });
});

app.post('/api/circuit-breaker/reset', (req, res) => {
    paymentProcessor.resetCircuitBreaker();
    res.json({ message: 'Circuit Breaker reset' });
});

app.post('/api/test/toggle-availability', (req, res) => {
    const isAvailable = paymentProcessor.toggleServiceAvailability();
    res.json({ isAvailable });
});

app.post('/api/test/set-success-rate', (req, res) => {
    const { rate } = req.body;
    paymentProcessor.setSuccessRate(rate);
    res.json({ successRate: rate });
});
startServer().catch(console.error);
