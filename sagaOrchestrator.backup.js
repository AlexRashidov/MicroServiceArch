const { v4: uuidv4 } = require('uuid');
const { Order, OrderSaga } = require('../models');
const KafkaProducer = require('../events/producer');  // ✅ Импорт класса

class SagaOrchestrator {
    constructor() {
        this.kafkaProducer = new KafkaProducer();  // ✅ Создаем экземпляр
    }

    /**
     * Создание Saga для нового заказа
     */
    async createOrderSaga(order) {
        const sagaId = `saga_${uuidv4()}`;

        // Создаем запись Saga
        const saga = new OrderSaga({
            sagaId,
            orderId: order._id,
            status: 'IN_PROGRESS',
            currentStep: 'ORDER_CREATED',
            steps: [{
                step: 'ORDER_CREATED',
                status: 'COMPLETED',
                timestamp: new Date()
            }]
        });
        await saga.save();

        // Обновляем заказ
        order.sagaId = sagaId;
        await order.save();

        // ✅ Инициализируем Kafka Producer если нужно
        if (!this.kafkaProducer.isConnected) {
            await this.kafkaProducer.initialize();
        }

        // ✅ Отправляем запрос на платеж
        await this.kafkaProducer.sendMessage('payment-requests', {
            sagaId,
            orderId: order._id,
            amount: order.totalAmount,
            userId: order.userId,
            timestamp: new Date()
        });

        // Обновляем шаг Saga
        saga.steps.push({
            step: 'PAYMENT_PROCESSING',
            status: 'IN_PROGRESS',
            timestamp: new Date()
        });
        saga.currentStep = 'PAYMENT_PROCESSING';
        await saga.save();

        return sagaId;
    }

    /**
     * Обработка ответа от Payment Service
     */
    async handlePaymentResponse(sagaId, success, error) {
        const saga = await OrderSaga.findOne({ sagaId }).populate('orderId');

        if (!saga) {
            console.error(`❌ Saga ${sagaId} not found`);
            return;
        }

        // Обновляем шаг платежа
        const paymentStep = saga.steps.find(s => s.step === 'PAYMENT_PROCESSING');
        if (paymentStep) {
            paymentStep.status = success ? 'COMPLETED' : 'FAILED';
            if (error) paymentStep.error = error;
            paymentStep.timestamp = new Date();
        }

        if (success) {
            // Платеж успешен → запрос уведомления
            saga.steps.push({
                step: 'NOTIFICATION_SENT',
                status: 'IN_PROGRESS',
                timestamp: new Date()
            });
            saga.currentStep = 'NOTIFICATION_SENT';

            await sendMessage('notification-requests', {
                sagaId,
                orderId: saga.orderId._id,
                userId: saga.orderId.userId,
                type: 'ORDER_PAID',
                amount: saga.orderId.totalAmount,
                timestamp: new Date()
            });

            // Обновляем заказ
            saga.orderId.paymentStatus = 'SUCCESS';
            await saga.orderId.save();

        } else {
            // Платеж не удался → компенсация
            await this.initiateCompensation(sagaId, `Payment failed: ${error}`);
        }

        await saga.save();
    }

    /**
     * Запуск компенсирующих транзакций
     */
    async initiateCompensation(sagaId, reason) {
        const saga = await OrderSaga.findOne({ sagaId }).populate('orderId');

        saga.status = 'COMPENSATING';
        saga.compensationSteps.push({
            step: 'REFUND_PROCESSED',
            status: 'IN_PROGRESS',
            timestamp: new Date(),
            metadata: { reason }
        });
        await saga.save();

        // Обновляем статус заказа
        saga.orderId.status = 'CANCELLED';
        saga.orderId.paymentStatus = 'FAILED';
        await saga.orderId.save();

        // Если был платеж → запрос возврата
        if (saga.orderId.paymentId) {
            await sendMessage('refund-requests', {
                sagaId,
                orderId: saga.orderId._id,
                paymentId: saga.orderId.paymentId,
                amount: saga.orderId.totalAmount,
                reason,
                timestamp: new Date()
            });
        }

        // Отправляем уведомление об отмене
        await sendMessage('notification-requests', {
            sagaId,
            orderId: saga.orderId._id,
            userId: saga.orderId.userId,
            type: 'ORDER_CANCELLED',
            reason,
            timestamp: new Date()
        });
    }

    /**
     * Получение статуса Saga
     */
    async getSagaStatus(sagaId) {
        const saga = await OrderSaga.findOne({ sagaId })
            .populate('orderId', 'userId items totalAmount status')
            .lean();

        if (!saga) return null;

        return {
            ...saga,
            progress: saga.getProgress ? saga.getProgress() : 0,
            summary: saga.getSummary ? saga.getSummary() : {}
        };
    }
}

module.exports = new SagaOrchestrator();