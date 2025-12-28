const express = require('express');
const mongoose = require('mongoose');
const consul = require('consul');
const { ApolloServer } = require('apollo-server-express');

// Импорты из вашей структуры
const { typeDefs, resolvers } = require('./resolvers/graphql');
const orderController = require('./resolvers/rest');

const app = express();
const PORT = process.env.PORT || 3005;

app.use(express.json());

const consulClient = new consul({
    host: process.env.CONSUL_HOST || 'consul',
    port: 8500,
    promisify: true
});

// Service registration with Consul
const registerWithConsul = async () => {
    try {
        await consulClient.agent.service.register({
            id: `order-service-${PORT}`,
            name: 'order-service',
            address: 'order-service',
            port: parseInt(PORT),
            tags: ['order', 'api', 'nodejs', 'rest', 'graphql', 'saga'],
            check: {
                http: `http://order-service:${PORT}/health`,
                interval: '10s',
                timeout: '5s',
                deregistercriticalserviceafter: '1m'
            }
        });
        console.log(`✅ Order service ${PORT} registered with Consul`);
    } catch (error) {
        console.error('❌ Consul registration failed:', error.message);
        // Retry after 5 seconds
        setTimeout(registerWithConsul, 5000);
    }
};

// REST Routes
app.post('/orders', orderController.createOrder);
app.get('/orders/:id', orderController.getOrderStatus);
app.post('/orders/:id/cancel', orderController.cancelOrder);
app.get('/orders/user/:userId', orderController.getOrdersByUser);
app.get('/saga/:sagaId', orderController.getSagaStatus);
app.get('/sagas', orderController.getAllSagas);
// gRPC тестовые маршруты
app.get('/api/grpc/test', orderController.testGrpcConnection);
app.get('/api/payments/grpc/:paymentId', orderController.checkPaymentStatusGrpc);
app.post('/api/payments/grpc/process', orderController.processPaymentGrpc);

// Health check endpoint
app.get('/health', (req, res) => {
    res.json({
        status: 'OK',
        service: 'order',
        port: PORT,
        consul: 'registered',
        mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
        kafka: 'initializing'
    });
});

// API Documentation endpoint
app.get('/api-docs', (req, res) => {
    res.json({
        message: 'Order Service API Documentation',
        version: '2.0.0',
        endpoints: {
            rest: {
                create_order: 'POST /orders',
                get_order: 'GET /orders/:id',
                cancel_order: 'POST /orders/:id/cancel',
                user_orders: 'GET /orders/user/:userId',
                saga_status: 'GET /saga/:sagaId',
                all_sagas: 'GET /sagas',
                health: 'GET /health'
            },
            graphql: {
                endpoint: 'POST /graphql',
                playground: 'GET /graphql'
            }
        },
        features: {
            saga_pattern: true,
            kafka_integration: true,
            compensation_transactions: true,
            consul_discovery: true
        }
    });
});

// Root endpoint
app.get('/', (req, res) => {
    res.json({
        message: 'Order Service API with Saga Pattern',
        version: '2.0.0',
        endpoints: {
            rest: {
                create_order: 'POST /orders',
                get_order: 'GET /orders/:id',
                cancel_order: 'POST /orders/:id/cancel',
                user_orders: 'GET /orders/user/:userId',
                saga_status: 'GET /saga/:sagaId',
                all_sagas: 'GET /sagas',
                health: 'GET /health',
                api_docs: 'GET /api-docs'
            },
            graphql: {
                endpoint: 'POST /graphql',
                playground: 'GET /graphql'
            }
        }
    });
});

// GraphQL
const server = new ApolloServer({
    typeDefs,
    resolvers,
    introspection: true,
    playground: true
});

async function startServer() {
    try {
        // MongoDB connection
        await mongoose.connect(process.env.MONGODB_URI || 'mongodb://mongodb:27017/orders', {
            useNewUrlParser: true,
            useUnifiedTopology: true
        });
        console.log('✅ MongoDB connected successfully');

        // Инициализация GraphQL
        await server.start();
        server.applyMiddleware({ app, path: '/graphql' });

        // Инициализация Kafka Producer/Consumer
        const producer = require('./events/producer');
        const consumer = require('./events/consumer');

        console.log('🔄 Initializing Kafka...');
        await producer.initialize();
        await consumer.initialize();
        console.log('✅ Kafka initialized');

        app.listen(PORT, '0.0.0.0', async () => {
            console.log(`🚀 Order Service running on port ${PORT}`);
            console.log(`📡 REST API: http://localhost:${PORT}`);
            console.log(`🔮 GraphQL: http://localhost:${PORT}/graphql`);
            console.log(`❤️  Health: http://localhost:${PORT}/health`);

            await registerWithConsul();
        });

    } catch (error) {
        console.error('❌ Failed to start server:', error);
        process.exit(1);
    }
}

// Graceful shutdown
process.on('SIGINT', async () => {
    console.log('Shutting down Order Service...');

    try {
        await consulClient.agent.service.deregister(`order-service-${PORT}`);
        console.log('✅ Successfully deregistered from Consul');
    } catch (error) {
        console.error('❌ Consul deregistration failed:', error);
    }

    try {
        await mongoose.connection.close();
        console.log('✅ MongoDB connection closed');
    } catch (error) {
        console.error('❌ Error closing MongoDB:', error);
    }

    process.exit(0);
});

// Обработка необработанных ошибок
process.on('unhandledRejection', (error) => {
    console.error('❌ Unhandled Promise Rejection:', error);
});

process.on('uncaughtException', (error) => {
    console.error('❌ Uncaught Exception:', error);
    process.exit(1);
});

// Запуск сервера
startServer().catch(error => {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
});