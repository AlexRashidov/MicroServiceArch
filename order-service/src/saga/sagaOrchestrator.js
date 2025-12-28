const { v4: uuidv4 } = require('uuid');
const { Order, OrderSaga } = require('../models');
const kafkaProducer = require('../events/producer');  // Добавить импорт

class SagaOrchestrator {
    async createOrderSaga(order) {
        try {
            const sagaId = 'saga_' + uuidv4();

            console.log(`[SAGA] Creating saga ${sagaId} for order ${order._id}`);

            // 1️⃣ ОБНОВЛЯЕМ СТАТУС ЗАКАЗА
            order.status = 'PROCESSING';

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

            // Сохраняем обновленный заказ
            order.sagaId = sagaId;
            await order.save();

            // 2️⃣ ОТПРАВЛЯЕМ СОБЫТИЕ В PAYMENT-SERVICE (вместо заглушки)
            const paymentEvent = {
                type: 'PAYMENT_REQUEST',
                sagaId: sagaId,
                orderId: order._id,
                userId: order.userId,
                amount: order.totalAmount,
                timestamp: new Date().toISOString(),
                metadata: {
                    items: order.items,
                    shippingAddress: order.shippingAddress
                }
            };

            await kafkaProducer.sendEvent('payment-requests', paymentEvent);
            console.log(`[SAGA] Payment request sent for saga ${sagaId}`);

            // Обновляем шаг Saga
            saga.steps.push({
                step: 'PAYMENT_PROCESSING',
                status: 'IN_PROGRESS',
                timestamp: new Date()
            });
            saga.currentStep = 'PAYMENT_PROCESSING';
            await saga.save();

            console.log(`[SAGA] Saga ${sagaId} created successfully`);
            return sagaId;

        } catch (error) {
            console.error('[SAGA ERROR] Failed to create saga:', error);
            throw error;
        }
    }

    // 3️⃣ ДОБАВИТЬ ПОЛНУЮ РЕАЛИЗАЦИЮ handlePaymentResponse
    async handlePaymentResponse(event) {
        try {
            const { sagaId, success, error, paymentId, orderId } = event;

            console.log(`[SAGA] Processing payment response for ${sagaId}:`, {
                success,
                paymentId,
                orderId
            });

            // Находим сагу и заказ
            const saga = await OrderSaga.findOne({ sagaId }).populate('orderId');
            if (!saga) {
                console.error(`[SAGA] Saga ${sagaId} not found`);
                return;
            }

            const order = saga.orderId;

            if (success) {
                // Успешная оплата
                order.status = 'PAID';
                order.paymentStatus = 'SUCCESS';
                order.paymentId = paymentId;

                saga.steps.push({
                    step: 'PAYMENT_VERIFIED',
                    status: 'COMPLETED',
                    timestamp: new Date()
                });
                saga.currentStep = 'PAYMENT_VERIFIED';
                saga.status = 'COMPLETED';

                console.log(`[SAGA] Payment successful for order ${order._id}`);

                // Отправляем уведомление
                await kafkaProducer.sendEvent('notification-requests', {
                    type: 'ORDER_PAID_NOTIFICATION',
                    orderId: order._id,
                    userId: order.userId,
                    amount: order.totalAmount,
                    sagaId: sagaId
                });

            } else {
                // Ошибка оплаты
                order.status = 'FAILED';
                order.paymentStatus = 'FAILED';

                saga.steps.push({
                    step: 'PAYMENT_PROCESSING',
                    status: 'FAILED',
                    error: error,
                    timestamp: new Date()
                });
                saga.status = 'FAILED';

                console.error(`[SAGA] Payment failed for order ${order._id}:`, error);

                // Инициируем компенсацию
                await this.initiateCompensation(sagaId, 'PAYMENT_FAILED', error);
            }

            // Сохраняем изменения
            await order.save();
            await saga.save();

            console.log(`[SAGA] Updated order ${order._id} status to: ${order.status}`);

        } catch (err) {
            console.error('[SAGA ERROR] Failed to handle payment response:', err);
        }
    }

    // 4️⃣ ДОБАВИТЬ ПОЛНУЮ РЕАЛИЗАЦИЮ initiateCompensation
    async initiateCompensation(sagaId, reason, details) {
        try {
            console.log(`[SAGA] Initiating compensation for ${sagaId}:`, reason);

            const saga = await OrderSaga.findOne({ sagaId }).populate('orderId');
            if (!saga) {
                console.error(`[SAGA] Saga ${sagaId} not found`);
                return;
            }

            const order = saga.orderId;

            // Обновляем статусы
            order.status = 'CANCELLED';
            saga.status = 'COMPENSATED';
            saga.currentStep = 'COMPENSATING';

            saga.compensationSteps.push({
                step: 'COMPENSATING',
                status: 'IN_PROGRESS',
                reason: reason,
                details: details,
                timestamp: new Date()
            });

            // Отправляем событие на возврат средств
            await kafkaProducer.sendEvent('compensation-requests', {
                type: 'REFUND_REQUEST',
                sagaId: sagaId,
                orderId: order._id,
                paymentId: order.paymentId,
                amount: order.totalAmount,
                reason: reason
            });

            await order.save();
            await saga.save();

            console.log(`[SAGA] Compensation initiated for saga ${sagaId}`);

        } catch (error) {
            console.error('[SAGA ERROR] Failed to initiate compensation:', error);
        }
    }

    // 5️⃣ ДОБАВИТЬ ДРУГИЕ МЕТОДЫ ДЛЯ КОНСЬЮМЕРА
    async handleNotificationResponse(event) {
        console.log(`[SAGA] Notification response:`, event);
        // Логика обработки уведомлений
    }

    async handleCompensationEvent(event) {
        console.log(`[SAGA] Compensation event:`, event);
        // Логика обработки компенсаций
    }
}

// Экспортируем экземпляр
const orchestrator = new SagaOrchestrator();
module.exports = orchestrator;