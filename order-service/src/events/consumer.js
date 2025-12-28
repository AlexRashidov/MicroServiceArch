const { Kafka } = require('kafkajs');
const sagaOrchestrator = require('../saga/sagaOrchestrator');

class KafkaConsumer {
    constructor() {
        this.kafka = null;
        this.consumer = null;
        this.isRunning = false;
        this.topics = ['payment-responses', 'notification-responses', 'compensation-events'];
    }

    async initialize() {
        try {
            console.log('🔄 Initializing Kafka Consumer...');

            this.kafka = new Kafka({
                clientId: 'order-service-consumer',
                brokers: ['kafka:9092'],
                retry: {
                    initialRetryTime: 100,
                    retries: 8
                }
            });

            this.consumer = this.kafka.consumer({
                groupId: 'order-service-group',
                sessionTimeout: 30000,
                heartbeatInterval: 3000
            });

            await this.consumer.connect();
            console.log('✅ Kafka Consumer connected');

            // Подписываемся на топики
            for (const topic of this.topics) {
                await this.consumer.subscribe({
                    topic,
                    fromBeginning: false
                });
                console.log(`✅ Subscribed to topic: ${topic}`);
            }

            // Начинаем слушать сообщения
            await this.startConsuming();

            // Обработка событий consumer
            this.consumer.on('consumer.crash', async (error) => {
                console.error('❌ Kafka Consumer crashed:', error);
                this.isRunning = false;
                setTimeout(() => this.initialize(), 5000);
            });

            this.consumer.on('consumer.disconnect', async () => {
                console.warn('⚠️ Kafka Consumer disconnected');
                this.isRunning = false;
            });

        } catch (error) {
            console.error('❌ Failed to initialize Kafka Consumer:', error.message);
            console.log('🔄 Retrying in 5 seconds...');
            setTimeout(() => this.initialize(), 5000);
        }
    }

    async startConsuming() {
        if (this.isRunning) {
            console.warn('⚠️ Consumer is already running');
            return;
        }

        try {
            await this.consumer.run({
                eachMessage: async ({ topic, partition, message, heartbeat, pause }) => {
                    try {
                        // Отправляем heartbeat для поддержания сессии
                        await heartbeat();

                        const event = JSON.parse(message.value.toString());
                        const eventType = message.headers?.['event-type']?.toString() || event.type;

                        console.log(`📥 Received event from ${topic}: ${eventType} (partition: ${partition})`);

                        // Логирование для отладки
                        console.log(`🔍 Event details:`, {
                            sagaId: event.sagaId,
                            orderId: event.orderId,
                            timestamp: event.timestamp || new Date().toISOString()
                        });

                        // Маршрутизация событий
                        switch (topic) {
                            case 'payment-responses':
                                if (event.type === 'PAYMENT_RESPONSE' || event.type === 'PAYMENT_PROCESSED') {
                                    await sagaOrchestrator.handlePaymentResponse(event);
                                }
                                break;

                            case 'notification-responses':
                                if (event.type === 'NOTIFICATION_RESPONSE' || event.type === 'NOTIFICATION_SENT') {
                                    await sagaOrchestrator.handleNotificationResponse(event);
                                }
                                break;

                            case 'compensation-events':
                                if (event.type === 'COMPENSATION_RESPONSE' || event.type === 'REFUND_PROCESSED') {
                                    await sagaOrchestrator.handleCompensationEvent(event);
                                }
                                break;

                            default:
                                console.warn(`⚠️ Unknown topic received: ${topic}`);
                        }

                    } catch (error) {
                        console.error(`❌ Error processing message from ${topic}:`, error);

                        // Можно добавить dead letter queue логику здесь
                        console.error(`💀 Failed message:`, {
                            topic,
                            partition,
                            offset: message.offset,
                            key: message.key?.toString(),
                            value: message.value.toString().substring(0, 200) + '...'
                        });
                    }
                },

                eachBatch: async ({ batch, heartbeat, pause }) => {
                    // Опционально: обработка батчами для производительности
                    for (let message of batch.messages) {
                        await heartbeat();
                        // Обработка каждого сообщения в батче
                    }
                }
            });

            this.isRunning = true;
            console.log('✅ Kafka Consumer started listening for messages');

        } catch (error) {
            console.error('❌ Error starting consumer:', error);
            this.isRunning = false;
            setTimeout(() => this.startConsuming(), 3000);
        }
    }

    async disconnect() {
        if (this.consumer) {
            try {
                await this.consumer.disconnect();
                this.isRunning = false;
                console.log('✅ Kafka Consumer disconnected');
            } catch (error) {
                console.error('❌ Error disconnecting consumer:', error);
            }
        }
    }
}

// Экспортируем singleton
const consumerInstance = new KafkaConsumer();
module.exports = consumerInstance;