const express = require('express');
const mongoose = require('mongoose');
const consul = require('consul');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json());

// Connect to MongoDB
mongoose.connect(process.env.MONGODB_URI || 'mongodb://mongodb:27017/auth', {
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
            id: `auth-service-${PORT}`,
            name: 'auth-service',
            address: 'auth-service',
            port: parseInt(PORT),
            tags: ['auth', 'api', 'nodejs'],
            check: {
                http: `http://auth-service:${PORT}/health`,
                interval: '10s',
                timeout: '5s'
            }
        });
        console.log(`Auth service ${PORT} registered with Consul`);
    } catch (error) {
        console.error('Consul registration failed:', error.message);
    }
};

// Routes
app.post('/auth/register', (req, res) => {
    res.json({
        message: 'User registered successfully',
        user: req.body
    });
});

app.post('/auth/login', (req, res) => {
    res.json({
        message: 'Login successful',
        token: 'test-jwt-token'
    });
});

app.get('/auth/verify', (req, res) => {
    res.json({ valid: true, user: { id: 1, email: 'test@example.com' } });
});

// Health check endpoint
app.get('/health', (req, res) => {
    res.status(200).json({
        status: 'OK',
        service: 'auth-service',
        port: PORT,
        timestamp: new Date().toISOString()

    });
});

app.get('/', (req, res) => {
    res.json({
        message: 'Auth Service is running',
        port: PORT
    });
});

// Start server
app.listen(PORT, '0.0.0.0', async () => {
    console.log(`Auth service running on port ${PORT}`);
    await registerWithConsul();
});

// Graceful shutdown
process.on('SIGINT', async () => {
    console.log('Deregistering from Consul...');
    try {
        await consulClient.agent.service.deregister(`auth-service-${PORT}`);
        console.log('Successfully deregistered from Consul');
    } catch (error) {
        console.error('Consul deregistration failed:', error);
    }
    process.exit(0);
});