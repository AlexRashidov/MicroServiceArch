const express = require('express');
const { ApolloServer } = require('apollo-server-express');
const typeDefs = require('./schema');
const resolvers = require('./resolvers');
const consul = require('consul');

const app = express();
const PORT = process.env.PORT || 4000;

// Consul client
const consulClient = consul({
    host: process.env.CONSUL_HOST || 'consul',
    port: 8500,
    promisify: true
});

// Service registration with Consul
const registerWithConsul = async () => {
    try {
        await consulClient.agent.service.register({
            id: `graphql-gateway-${PORT}`,
            name: 'graphql-gateway',
            address: 'graphql-gateway',
            port: parseInt(PORT),
            tags: ['graphql', 'gateway', 'api', 'nodejs'],
            check: {
                http: `http://graphql-gateway:${PORT}/health`,
                interval: '10s',
                timeout: '5s',
                deregistercriticalserviceafter: '1m'
            }
        });
        console.log(`GraphQL Gateway ${PORT} registered with Consul`);
    } catch (error) {
        console.error('Consul registration failed:', error.message);
        setTimeout(registerWithConsul, 5000);
    }
};

// Create Apollo Server
const server = new ApolloServer({
    typeDefs,
    resolvers,
    introspection: true,
    playground: true
});

// Start server
async function startServer() {
    await server.start();
    server.applyMiddleware({ app, path: '/graphql' });

    // Health check
    app.get('/health', (req, res) => {
        res.json({
            status: 'OK',
            service: 'graphql-gateway',
            port: PORT
        });
    });

    app.listen(PORT, '0.0.0.0', async () => {
        console.log(`🚀 GraphQL Gateway running on port ${PORT}`);
        console.log(`📚 GraphQL Playground: http://localhost:${PORT}/graphql`);
        await registerWithConsul();
    });
}

// Graceful shutdown
process.on('SIGINT', async () => {
    console.log('Deregistering from Consul...');
    try {
        await consulClient.agent.service.deregister(`graphql-gateway-${PORT}`);
        console.log('Successfully deregistered from Consul');
    } catch (error) {
        console.error('Consul deregistration failed:', error);
    }
    process.exit(0);
});

startServer().catch(console.error);