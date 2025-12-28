const { Kafka } = require('kafkajs');
const paymentProcessor = require('../paymentProcessor');

class PaymentKafkaConsumer {
    constructor() {
        this.kafka = new Kafka({
            clientId: 'payment-service',
            brokers: ['kafka:9092']
        });

        this.consumer = this.kafka.consumer({
            groupId: 'payment-service-group'
        });
        this.producer = this.kafka.producer();
        this.isConnected = false;
    }

    async connect() {
        try {
            console.log('🔄 Connecting to Kafka...');

            await this.consumer.connect();
            await this.producer.connect();

            // ПОДПИСКА НА ТОПИК ЗАПРОСОВ ОПЛАТЫ
            await this.consumer.subscribe({
                topic: 'payment-requests',
                fromBeginning: true
            });

            console.log('✅ Subscribed to payment-requests topic');

            // Запускаем обработку сообщений
            await this.startConsuming();
            this.isConnected = true;

        } catch (error) {
            console.error('❌ Kafka connection error:', error);
            // Переподключение через 5 секунд
            setTimeout(() => this.connect(), 5000);
        }
    }

    async startConsuming() {
        await this.consumer.run({
            eachMessage: async ({ topic, partition, message }) => {
                let event; // ← ОБЪЯВЛЯЕМ ЗДЕСЬ!

                try {
                    event = JSON.parse(message.value.toString()); // ← ПРИСВАИВАЕМ
                    console.log(`📥 [${topic}] Payment request received for order: ${event.orderId}`);

                    // Обработка платежа
                    const result = await paymentProcessor.processPaymentWithCircuitBreaker({

                        orderId: event.orderId,
                        userId: event.userId,
                        amount: event.amount,
                        sagaId: event.sagaId,
                        timestamp: event.timestamp
                    });

                    console.log(`✅ Payment ${result.id} processed for order ${event.orderId}`);

                    // Отправка ответа в order-service
                    await this.sendPaymentResponse(event.sagaId, event.orderId, result);

                } catch (error) {
                    console.error(`❌ Error processing payment request:`, error.message);

                    // Теперь event доступен!
                    if (event) {
                        await this.sendPaymentError(event.sagaId, event.orderId, error.message);
                    } else {
                        console.error('❌ Cannot send error response: event is undefined');
                    }
                }
            }
        });

        console.log('🎧 Kafka Consumer started listening for messages');
    }

    async sendPaymentResponse(sagaId, orderId, paymentResult) {
        try {
            await this.producer.send({
                topic: 'payment-responses',
                messages: [{
                    key: sagaId,
                    value: JSON.stringify({
                        type: 'PAYMENT_RESPONSE',
                        sagaId: sagaId,
                        orderId: orderId,
                        success: paymentResult.status === 'SUCCESS',
                        paymentId: paymentResult.id,
                        status: paymentResult.status,
                        amount: paymentResult.amount,
                        timestamp: new Date().toISOString()
                    }),
                    headers: {
                        'event-type': 'PAYMENT_RESPONSE',
                        'service': 'payment-service'
                    }
                }]
            });

            console.log(`📤 Payment response sent for saga ${sagaId}`);

        } catch (error) {
            console.error('❌ Error sending payment response:', error);
        }
    }

    async sendPaymentError(sagaId, orderId, errorMessage) {
        try {
            await this.producer.send({
                topic: 'payment-responses',
                messages: [{
                    key: sagaId,
                    value: JSON.stringify({
                        type: 'PAYMENT_RESPONSE',
                        sagaId: sagaId,
                        orderId: orderId,
                        success: false,
                        error: errorMessage,
                        timestamp: new Date().toISOString()
                    }),
                    headers: {
                        'event-type': 'PAYMENT_ERROR',
                        'service': 'payment-service'
                    }
                }]
            });

            console.log(`📤 Payment error response sent for saga ${sagaId}`);

        } catch (error) {
            console.error('❌ Error sending payment error response:', error);
        }
    }

    async disconnect() {
        if (this.isConnected) {
            await this.consumer.disconnect();
            await this.producer.disconnect();
            this.isConnected = false;
            console.log('✅ Kafka Consumer disconnected');
        }
    }
}

// Экспортируем singleton
const consumerInstance = new PaymentKafkaConsumer();
module.exports = consumerInstance;