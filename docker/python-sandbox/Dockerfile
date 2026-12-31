FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    MPLBACKEND=Agg \
    MPLCONFIGDIR=/tmp/mpl \
    HOME=/tmp \
    OPENBLAS_NUM_THREADS=1 \
    OMP_NUM_THREADS=1

# Buat user non-root UID/GID 1000 agar cocok dengan user `node` di container `app`.
RUN groupadd -g 1000 sandbox && useradd -m -u 1000 -g 1000 -s /usr/sbin/nologin sandbox

COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r /tmp/requirements.txt \
    && rm -f /tmp/requirements.txt

COPY predict_helper.py /opt/hoshi/predict_helper.py
RUN chmod 0555 /opt/hoshi/predict_helper.py

WORKDIR /workspace
USER 1000:1000
CMD ["python3", "-c", "print('hoshi-python-sandbox ready')"]
