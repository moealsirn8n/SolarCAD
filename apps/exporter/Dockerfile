FROM python:3.12-slim
WORKDIR /opt/exporter
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HOME=/tmp
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./
USER 65534
CMD ["python", "worker.py"]
