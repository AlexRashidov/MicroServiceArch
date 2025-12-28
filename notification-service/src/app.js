const express = require('express');
const { Kafka } = require('kafkajs');
const consul = require('consul');

const app = express();
const PORT = process.env.PORT || 3007;

app.use(express.json());

// Consul client - исправлено: используем new
const consulClient = new consul({
    host: process.env.CONSUL_HOST || 'consul',
    port: 8500,
    promisify: true
});

// Service registration with Consul
const registerWithConsul = async () => {
    try {
        await consulClient.agent.service.register({
            id: `notification-service-${PORT}`,
            name: 'notification-service',
            address: 'notification-service',
            port: parseInt(PORT),
            tags: ['notification', 'saga', 'kafka', 'messaging'], // Правильные теги
            check: {
                http: `http://notification-service:${PORT}/health`,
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

// Kafka setup
const kafka = new Kafka({
    clientId: 'notification-service',
    brokers: ['kafka:9092'],
    retry: {
        initialRetryTime: 100,
        retries: 8
    }
});

let producer;
let consumer;

// Notification Service
class NotificationService {
    constructor() {
        this.successRate = 0.85; // 85% success rate for notifications
        this.sentNotifications = new Map();
        this.notificationTypes = {
            ORDER_CONFIRMED: {
                template: 'order-confirmation',
                channels: ['email', 'sms'],
                priority: 'high'
            },
            ORDER_CANCELLED: {
                template: 'order-cancellation',
                channels: ['email'],
                priority: 'medium'
            },
            PAYMENT_RECEIVED: {
                template: 'payment-received',
                channels: ['email'],
                priority: 'high'
            },
            SHIPPING_UPDATE: {
                template: 'shipping-update',
                channels: ['email', 'sms'],
                priority: 'medium'
            }
        };
    }

    /**
     * Send order confirmation notification
     */
    async sendOrderConfirmation(orderData) {
        const { orderId, userId, amount, items, sagaId, paymentId } = orderData;
        const notificationId = `notif_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

        console.log(`📧 Sending order confirmation for Order: ${orderId}, User: ${userId}`);

        // Store notification
        this.sentNotifications.set(notificationId, {
            orderId,
            userId,
            sagaId,
            type: 'ORDER_CONFIRMED',
            status: 'sending',
            timestamp: new Date()
        });

        // Simulate notification sending delay
        await new Promise(resolve => setTimeout(resolve, 800));

        // Determine if notification is successful
        const success = Math.random() < this.successRate;

        let result;
        if (success) {
            // Successful notification
            result = {
                success: true,
                notificationId,
                message: 'Order confirmation sent successfully',
                details: {
                    channels: ['email', 'sms'],
                    sentAt: new Date().toISOString(),
                    template: 'order-confirmation',
                    metadata: {
                        orderTotal: `$${amount}`,
                        itemCount: items?.length || 0,
                        paymentMethod: 'Credit Card'
                    }
                }
            };

            console.log(`✅ Order confirmation sent: ${notificationId} for Order: ${orderId}`);

            // Update notification status
            this.sentNotifications.set(notificationId, {
                ...this.sentNotifications.get(notificationId),
                status: 'sent',
                completedAt: new Date(),
                channels: result.details.channels
            });

        } else {
            // Failed notification
            const errors = [
                { code: 'EMAIL_FAILED', message: 'Failed to send email' },
                { code: 'SMS_FAILED', message: 'Failed to send SMS' },
                { code: 'USER_OPT_OUT', message: 'User has opted out of notifications' },
                { code: 'INVALID_EMAIL', message: 'Invalid email address' },
                { code: 'RATE_LIMITED', message: 'Rate limit exceeded' }
            ];

            const error = errors[Math.floor(Math.random() * errors.length)];

            result = {
                success: false,
                notificationId,
                error: error.message,
                errorCode: error.code,
                message: 'Failed to send notification',
                details: {
                    attemptedAt: new Date().toISOString(),
                    errorDetails: error.message
                }
            };

            console.log(`❌ Notification failed: ${error.code} for Order: ${orderId}`);

            // Update notification status
            this.sentNotifications.set(notificationId, {
                ...this.sentNotifications.get(notificationId),
                status: 'failed',
                error: error.message,
                errorCode: error.code,
                completedAt: new Date()
            });
        }

        return result;
    }

    /**
     * Send order cancellation notification
     */
    async sendOrderCancellation(orderData) {
        const { orderId, userId, reason, sagaId } = orderData;
        const notificationId = `cancel_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

        console.log(`📧 Sending cancellation notification for Order: ${orderId}, Reason: ${reason}`);

        // Store notification
        this.sentNotifications.set(notificationId, {
            orderId,
            userId,
            sagaId,
            type: 'ORDER_CANCELLED',
            status: 'sending',
            timestamp: new Date(),
            reason
        });

        // Simulate notification sending delay
        await new Promise(resolve => setTimeout(resolve, 600));

        // Cancellation notifications have higher success rate
        const success = Math.random() < 0.9;

        if (success) {
            console.log(`✅ Cancellation notification sent: ${notificationId}`);

            this.sentNotifications.set(notificationId, {
                ...this.sentNotifications.get(notificationId),
                status: 'sent',
                completedAt: new Date(),
                channels: ['email']
            });

            return {
                success: true,
                notificationId,
                message: 'Cancellation notification sent'
            };
        }

        return {
            success: false,
            notificationId: null,
            error: 'Failed to send cancellation notification'
        };
    }

    /**
     * Get notification status
     */
    getNotificationStatus(notificationId) {
        return this.sentNotifications.get(notificationId) || null;
    }

    /**
     * Get statistics
     */
    getStats() {
        const notifications = Array.from(this.sentNotifications.values());

        return {
            totalNotifications: notifications.length,
            sent: notifications.filter(n => n.status === 'sent').length,
            failed: notifications.filter(n => n.status === 'failed').length,
            sending: notifications.filter(n => n.status === 'sending').length,
            successRate: this.successRate * 100,
            notificationTypes: {
                ORDER_CONFIRMED: notifications.filter(n => n.type === 'ORDER_CONFIRMED').length,
                ORDER_CANCELLED: notifications.filter(n => n.type === 'ORDER_CANCELLED').length
            }
        };
    }
}

const notificationService = new NotificationService();

// Initialize Kafka connections
async function initializeKafka() {
    try {
        console.log('🔄 Initializing Kafka connections...');

        producer = kafka.producer();
        consumer = kafka.consumer({
            groupId: 'notification-service-group',
            sessionTimeout: 30000,
            heartbeatInterval: 3000
        });

        // Connect producer and consumer
        await producer.connect();
        await consumer.connect();

        console.log('✅ Kafka Producer connected');
        console.log('✅ Kafka Consumer connected');

        // Subscribe to notification requests and compensation events
        await consumer.subscribe({
            topic: 'notification-requests',
            fromBeginning: false
        });

        await consumer.subscribe({
            topic: 'compensation-events',
            fromBeginning: false
        });

        console.log('✅ Subscribed to topics: notification-requests, compensation-events');

        // Start consuming messages
        await consumer.run({
            eachMessage: async ({ topic, partition, message, heartbeat }) => {
                try {
                    // Send heartbeat to keep connection alive
                    await heartbeat();

                    const event = JSON.parse(message.value.toString());
                    const eventType = message.headers?.['event-type']?.toString() || event.type;

                    console.log(`📥 Received ${eventType} from ${topic}, Saga: ${event.sagaId}`);

                    if (topic === 'notification-requests' && eventType === 'ORDER_CONFIRMED') {
                        console.log(`📧 Processing notification for Order: ${event.orderId}, Saga: ${event.sagaId}`);

                        // Send order confirmation notification
                        const notificationResult = await notificationService.sendOrderConfirmation({
                            orderId: event.orderId,
                            userId: event.userId,
                            amount: event.amount,
                            items: event.items,
                            sagaId: event.sagaId,
                            paymentId: event.paymentId,
                            metadata: event.metadata
                        });

                        // Prepare response event
                        const responseEvent = {
                            type: 'NOTIFICATION_RESPONSE',
                            sagaId: event.sagaId,
                            orderId: event.orderId,
                            userId: event.userId,
                            success: notificationResult.success,
                            notificationId: notificationResult.notificationId,
                            error: notificationResult.error,
                            errorCode: notificationResult.errorCode,
                            message: notificationResult.message,
                            timestamp: new Date(),
                            metadata: {
                                originalEventId: eventType,
                                processedBy: 'notification-service',
                                processingTime: Date.now() - new Date(event.timestamp).getTime(),
                                notificationDetails: notificationResult.details
                            }
                        };

                        // Send notification response
                        await producer.send({
                            topic: 'notification-responses',
                            messages: [{
                                key: event.sagaId,
                                value: JSON.stringify(responseEvent),
                                headers: {
                                    'event-type': 'NOTIFICATION_RESPONSE',
                                    'timestamp': new Date().toISOString(),
                                    'service': 'notification-service'
                                }
                            }]
                        });

                        console.log(`📤 Sent notification response for Saga: ${event.sagaId}, Success: ${notificationResult.success}`);

                    } else if (topic === 'compensation-events' && eventType === 'ORDER_CANCELLED') {
                        // Send cancellation notification
                        console.log(`📧 Sending cancellation notification for Order: ${event.orderId}`);

                        await notificationService.sendOrderCancellation({
                            orderId: event.orderId,
                            userId: event.userId,
                            reason: event.reason,
                            sagaId: event.sagaId,
                            amount: event.amount
                        });

                        console.log(`✅ Cancellation notification sent for Saga: ${event.sagaId}`);
                    }

                } catch (error) {
                    console.error(`❌ Error processing message from ${topic}:`, error);

                    // Log error details for debugging
                    console.error('🔍 Error details:', {
                        topic,
                        partition,
                        errorMessage: error.message,
                        stack: error.stack
                    });
                }
            }
        });

        console.log('✅ Kafka Consumer started listening');

        // Handle consumer events
        consumer.on('consumer.crash', async (error) => {
            console.error('❌ Kafka Consumer crashed:', error);
            setTimeout(initializeKafka, 5000);
        });

    } catch (error) {
        console.error('❌ Failed to initialize Kafka:', error.message);
        console.log('🔄 Retrying in 5 seconds...');
        setTimeout(initializeKafka, 5000);
    }
}

// Health check endpoint
app.get('/health', (req, res) => {
    const health = {
        status: 'OK',
        service: 'notification',
        port: PORT,
        consul: 'registered',
        kafka: producer && consumer ? 'connected' : 'disconnected',
        stats: notificationService.getStats(),
        uptime: process.uptime(),
        timestamp: new Date().toISOString()
    };

    res.json(health);
});

// REST API endpoints for testing
app.get('/api/notifications/stats', (req, res) => {
    res.json({
        success: true,
        stats: notificationService.getStats(),
        timestamp: new Date().toISOString()
    });
});

app.post('/api/notifications/send', async (req, res) => {
    try {
        const { orderId, userId, amount, type } = req.body;

        if (!orderId || !userId || !type) {
            return res.status(400).json({
                success: false,
                error: 'Missing required fields: orderId, userId, type'
            });
        }

        let result;
        if (type === 'ORDER_CONFIRMED') {
            result = await notificationService.sendOrderConfirmation({
                orderId,
                userId,
                amount: amount || 0,
                items: [],
                sagaId: 'manual-test'
            });
        } else if (type === 'ORDER_CANCELLED') {
            result = await notificationService.sendOrderCancellation({
                orderId,
                userId,
                reason: 'Manual test',
                sagaId: 'manual-test'
            });
        } else {
            return res.status(400).json({
                success: false,
                error: 'Invalid notification type. Use ORDER_CONFIRMED or ORDER_CANCELLED'
            });
        }

        res.json({
            success: true,
            notification: result,
            timestamp: new Date().toISOString()
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

app.get('/api/notifications/:notificationId', (req, res) => {
    const notification = notificationService.getNotificationStatus(req.params.notificationId);

    if (notification) {
        res.json({
            success: true,
            notification,
            timestamp: new Date().toISOString()
        });
    } else {
        res.status(404).json({
            success: false,
            error: 'Notification not found'
        });
    }
});

// Root endpoint
app.get('/', (req, res) => {
    res.json({
        message: 'Notification Service for Saga Pattern',
        version: '1.0.0',
        endpoints: {
            health: 'GET /health',
            stats: 'GET /api/notifications/stats',
            send_notification: 'POST /api/notifications/send',
            get_notification: 'GET /api/notifications/:notificationId'
        },
        features: {
            kafka_integration: true,
            consul_discovery: true,
            email_notifications: true,
            sms_notifications: true,
            order_confirmation: true,
            order_cancellation: true
        }
    });
});

// Graceful shutdown
async function shutdown() {
    console.log('Shutting down Notification Service...');

    try {
        if (consumer) {
            await consumer.disconnect();
            console.log('✅ Kafka Consumer disconnected');
        }

        if (producer) {
            await producer.disconnect();
            console.log('✅ Kafka Producer disconnected');
        }
    } catch (error) {
        console.error('❌ Error disconnecting Kafka:', error);
    }

    try {
        await consulClient.agent.service.deregister(`notification-service-${PORT}`);
        console.log('✅ Deregistered from Consul');
    } catch (error) {
        console.error('❌ Consul deregistration failed:', error);
    }

    process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// Error handling
process.on('unhandledRejection', (error) => {
    console.error('❌ Unhandled Promise Rejection:', error);
});

process.on('uncaughtException', (error) => {
    console.error('❌ Uncaught Exception:', error);
    shutdown();
});

// Start the service
app.listen(PORT, '0.0.0.0', async () => {
    console.log(`🚀 Notification Service running on port ${PORT}`);

    try {
        await registerWithConsul();
        await initializeKafka();
        console.log('✅ Notification Service fully initialized');
    } catch (error) {
        console.error('❌ Failed to initialize Notification Service:', error);
        process.exit(1);
    }
});