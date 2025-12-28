const express = require('express');
const mongoose = require('mongoose');
const consul = require('consul');

const app = express();
const PORT = process.env.PORT || 3002;

app.use(express.json());

// Connect to MongoDB
mongoose.connect(process.env.MONGODB_URI || 'mongodb://mongodb:27017/catalog', {
    useNewUrlParser: true,
    useUnifiedTopology: true,
});

// Правильная настройка Consul клиента
const consulClient = consul({
    host: process.env.CONSUL_HOST || 'consul',
    port: 8500,
    promisify: true
});

// Service registration
const registerWithConsul = async () => {
    try {
        await consulClient.agent.service.register({
            id: `catalog-service-${PORT}`,
            name: 'catalog-service',
            address: 'catalog-service',
            port: parseInt(PORT),
            tags: ['catalog', 'api', 'nodejs'],
            check: {
                http: `http://catalog-service:${PORT}/health`,
                interval: '10s',
                timeout: '5s'
            }
        });
        console.log(`Catalog service ${PORT} registered with Consul`);
    } catch (error) {
        console.error('Consul registration failed:', error.message);
    }
};

// Routes
app.get('/products', (req, res) => {
    res.json({
        message: 'Get all products',
        products: [
            { id: 1, name: 'Product 1', price: 100 },
            { id: 2, name: 'Product 2', price: 200 }
        ]
    });
});

app.post('/products', (req, res) => {
    res.json({
        message: 'Product created successfully',
        product: req.body
    });
});

app.get('/products/:id', (req, res) => {
    res.json({
        id: req.params.id,
        name: 'Test Product',
        price: 99.99
    });
});

// Health check endpoint
app.get('/health', (req, res) => {
    res.status(200).json({
        status: 'OK',
        service: 'catalog-service',
        port: PORT,
        timestamp: new Date().toISOString()

    });
});

app.get('/', (req, res) => {
    res.json({
        message: 'Catalog Service is running',
        port: PORT
    });
});

// Start server
app.listen(PORT, '0.0.0.0', async () => {
    console.log(`Catalog service running on port ${PORT}`);
    await registerWithConsul();
});

// Graceful shutdown
process.on('SIGINT', async () => {
    console.log('Deregistering from Consul...');
    try {
        await consulClient.agent.service.deregister(`catalog-service-${PORT}`);
        console.log('Successfully deregistered from Consul');
    } catch (error) {
        console.error('Consul deregistration failed:', error);
    }
    process.exit(0);
});